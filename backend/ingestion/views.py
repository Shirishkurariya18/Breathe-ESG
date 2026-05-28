from django.utils import timezone
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Tenant, IngestionBatch, EmissionRecord, AuditLog
from .serializers import (
    TenantSerializer, IngestionBatchSerializer,
    EmissionRecordSerializer, AuditLogSerializer
)
from .parsers import parse_sap, parse_utility, parse_travel


PARSERS = {
    'sap': parse_sap,
    'utility': parse_utility,
    'travel': parse_travel,
}

SCOPE_FOR_SOURCE = {'sap': '1', 'utility': '2', 'travel': '3'}


class TenantViewSet(viewsets.ModelViewSet):
    queryset = Tenant.objects.all()
    serializer_class = TenantSerializer


class IngestionBatchViewSet(viewsets.ModelViewSet):
    queryset = IngestionBatch.objects.select_related('tenant').all()
    serializer_class = IngestionBatchSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        tenant_id = self.request.query_params.get('tenant')
        if tenant_id:
            qs = qs.filter(tenant_id=tenant_id)
        return qs


class UploadView(APIView):
    """
    POST /api/upload/
    Multipart: file, source_type, tenant_id
    """
    def post(self, request):
        file = request.FILES.get('file')
        source_type = request.data.get('source_type')
        tenant_id = request.data.get('tenant_id')

        if not file or not source_type or not tenant_id:
            return Response(
                {'error': 'file, source_type, and tenant_id are required'},
                status=status.HTTP_400_BAD_REQUEST
            )

        if source_type not in PARSERS:
            return Response(
                {'error': f"source_type must be one of {list(PARSERS.keys())}"},
                status=status.HTTP_400_BAD_REQUEST
            )

        try:
            tenant = Tenant.objects.get(id=tenant_id)
        except Tenant.DoesNotExist:
            return Response({'error': 'Tenant not found'}, status=status.HTTP_404_NOT_FOUND)

        try:
            csv_text = file.read().decode('utf-8', errors='replace')
        except Exception as e:
            return Response({'error': f"Cannot read file: {e}"}, status=status.HTTP_400_BAD_REQUEST)

        batch = IngestionBatch.objects.create(
            tenant=tenant,
            source_type=source_type,
            filename=file.name,
            status='processing',
        )

        try:
            parser = PARSERS[source_type]
            results = parser(csv_text)
        except Exception as e:
            batch.status = 'failed'
            batch.error_message = str(e)
            batch.save()
            return Response({'error': f"Parse error: {e}", 'batch_id': str(batch.id)}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)

        ok = err = suspicious = 0
        for r in results:
            if r['status'] == 'error':
                err += 1
                EmissionRecord.objects.create(
                    tenant=tenant,
                    batch=batch,
                    scope=SCOPE_FOR_SOURCE[source_type],
                    category='parse_error',
                    activity_date=timezone.now().date(),
                    quantity=0,
                    unit='',
                    raw_data=r.get('raw', {}),
                    source_row_number=r.get('row_num'),
                    status='suspicious',
                    notes=r.get('error', 'Parse error'),
                )
            else:
                ok += 1
                if r['status'] == 'suspicious':
                    suspicious += 1
                rd = r['record_data']
                EmissionRecord.objects.create(
                    tenant=tenant,
                    batch=batch,
                    scope=rd['scope'],
                    category=rd['category'],
                    activity_date=rd['activity_date'],
                    quantity=rd['quantity'],
                    unit=rd['unit'],
                    quantity_original=rd.get('quantity_original'),
                    unit_original=rd.get('unit_original', ''),
                    facility_or_cost_center=rd.get('facility_or_cost_center', ''),
                    notes=rd.get('notes', ''),
                    raw_data=r['raw'],
                    source_row_number=r.get('row_num'),
                    status='suspicious' if r['status'] == 'suspicious' else 'pending',
                )

        batch.status = 'done'
        batch.total_rows = len(results)
        batch.parsed_rows = ok
        batch.failed_rows = err
        batch.save()

        return Response({
            'batch_id': str(batch.id),
            'total': len(results),
            'parsed': ok,
            'failed': err,
            'suspicious': suspicious,
        }, status=status.HTTP_201_CREATED)


class EmissionRecordViewSet(viewsets.ModelViewSet):
    queryset = EmissionRecord.objects.select_related('tenant', 'batch').all()
    serializer_class = EmissionRecordSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        if params.get('tenant'):
            qs = qs.filter(tenant_id=params['tenant'])
        if params.get('batch'):
            qs = qs.filter(batch_id=params['batch'])
        if params.get('scope'):
            qs = qs.filter(scope=params['scope'])
        if params.get('status'):
            qs = qs.filter(status=params['status'])
        if params.get('source_type'):
            qs = qs.filter(batch__source_type=params['source_type'])
        return qs

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        record = self.get_object()
        before = {'status': record.status}
        record.status = 'approved'
        record.reviewed_by = request.data.get('reviewer', 'analyst')
        record.reviewed_at = timezone.now()
        record.review_notes = request.data.get('notes', '')
        record.save()
        AuditLog.objects.create(
            record=record, action='approved',
            actor=record.reviewed_by,
            before=before, after={'status': 'approved'},
            notes=record.review_notes,
        )
        return Response(EmissionRecordSerializer(record).data)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        record = self.get_object()
        before = {'status': record.status}
        record.status = 'rejected'
        record.reviewed_by = request.data.get('reviewer', 'analyst')
        record.reviewed_at = timezone.now()
        record.review_notes = request.data.get('notes', '')
        record.save()
        AuditLog.objects.create(
            record=record, action='rejected',
            actor=record.reviewed_by,
            before=before, after={'status': 'rejected'},
            notes=record.review_notes,
        )
        return Response(EmissionRecordSerializer(record).data)

    @action(detail=False, methods=['post'])
    def bulk_approve(self, request):
        ids = request.data.get('ids', [])
        reviewer = request.data.get('reviewer', 'analyst')
        updated = 0
        for rid in ids:
            try:
                r = EmissionRecord.objects.get(id=rid)
                before = {'status': r.status}
                r.status = 'approved'
                r.reviewed_by = reviewer
                r.reviewed_at = timezone.now()
                r.save()
                AuditLog.objects.create(record=r, action='bulk_approved', actor=reviewer, before=before, after={'status': 'approved'})
                updated += 1
            except EmissionRecord.DoesNotExist:
                pass
        return Response({'updated': updated})


class DashboardStatsView(APIView):
    def get(self, request):
        tenant_id = request.query_params.get('tenant')
        qs = EmissionRecord.objects.all()
        if tenant_id:
            qs = qs.filter(tenant_id=tenant_id)

        total = qs.count()
        pending = qs.filter(status='pending').count()
        approved = qs.filter(status='approved').count()
        rejected = qs.filter(status='rejected').count()
        suspicious = qs.filter(status='suspicious').count()

        scope_counts = {
            'scope_1': qs.filter(scope='1').count(),
            'scope_2': qs.filter(scope='2').count(),
            'scope_3': qs.filter(scope='3').count(),
        }

        batches = IngestionBatch.objects.all()
        if tenant_id:
            batches = batches.filter(tenant_id=tenant_id)

        return Response({
            'total_records': total,
            'pending': pending,
            'approved': approved,
            'rejected': rejected,
            'suspicious': suspicious,
            'scopes': scope_counts,
            'total_batches': batches.count(),
        })


class AuditLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = AuditLog.objects.select_related('record').all()
    serializer_class = AuditLogSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        record_id = self.request.query_params.get('record')
        if record_id:
            qs = qs.filter(record_id=record_id)
        return qs

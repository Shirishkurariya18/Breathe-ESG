from django.contrib import admin
from .models import Tenant, IngestionBatch, EmissionRecord, AuditLog

@admin.register(Tenant)
class TenantAdmin(admin.ModelAdmin):
    list_display = ['name', 'slug', 'created_at']

@admin.register(IngestionBatch)
class BatchAdmin(admin.ModelAdmin):
    list_display = ['filename', 'source_type', 'tenant', 'status', 'total_rows', 'parsed_rows', 'failed_rows', 'uploaded_at']
    list_filter = ['source_type', 'status', 'tenant']

@admin.register(EmissionRecord)
class RecordAdmin(admin.ModelAdmin):
    list_display = ['category', 'scope', 'quantity', 'unit', 'activity_date', 'status', 'tenant']
    list_filter = ['scope', 'status', 'batch__source_type']
    search_fields = ['category', 'facility_or_cost_center']

@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ['record', 'action', 'actor', 'timestamp']
    list_filter = ['action']

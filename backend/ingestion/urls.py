from django.urls import path, include
from rest_framework.routers import DefaultRouter
from .views import (
    TenantViewSet, IngestionBatchViewSet, EmissionRecordViewSet,
    AuditLogViewSet, UploadView, DashboardStatsView
)

router = DefaultRouter()
router.register(r'tenants', TenantViewSet)
router.register(r'batches', IngestionBatchViewSet)
router.register(r'records', EmissionRecordViewSet)
router.register(r'audit-logs', AuditLogViewSet)

urlpatterns = [
    path('', include(router.urls)),
    path('upload/', UploadView.as_view()),
    path('stats/', DashboardStatsView.as_view()),
]

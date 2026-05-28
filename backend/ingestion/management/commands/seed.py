from django.core.management.base import BaseCommand
from django.contrib.auth.models import User
from ingestion.models import Tenant, IngestionBatch, EmissionRecord
from ingestion.parsers import parse_sap, parse_utility, parse_travel
from django.utils import timezone

SAP_SAMPLE = """Buchungsdatum,Werk,Material,Menge,Einheit,Kostenstelle,Materialkurztext
15.03.2024,PL01,DIESEL,450.5,L,CC-OPS-01,Diesel Fuel
16.03.2024,PL01,DIESEL,380.0,L,CC-OPS-01,Diesel Fuel
17.03.2024,PL02,NATURAL_GAS,1200,M3,CC-UTIL-03,Natural Gas
18.03.2024,PL01,PETROL,200,GAL,CC-FLEET-02,Petrol Unleaded
19.03.2024,PL03,DIESEL,9999999,L,CC-OPS-04,Suspicious Large Value
20.03.2024,PL01,LPG,500,KG,CC-OPS-01,LPG Cylinders
21.03.2024,PL02,FUEL_OIL,750,L,CC-UTIL-03,Heavy Fuel Oil
22.03.2024,PL01,DIESEL,bad_value,L,CC-OPS-01,Parse Error Row
23.03.2024,PL01,DIESEL,310.0,L,CC-OPS-02,Diesel Fuel
24.03.2024,PL03,NATURAL_GAS,980,M3,CC-UTIL-03,Natural Gas"""

UTILITY_SAMPLE = """meter_id,service_address,billing_start,billing_end,usage_kwh,tariff_code
MTR-4421,Building A 1st Floor,2024-02-18,2024-03-19,4821.3,B19-E
MTR-4422,Building A 2nd Floor,2024-02-18,2024-03-19,1203.7,B19-E
MTR-4423,Building B Warehouse,2024-02-15,2024-03-14,18750.0,B20-I
MTR-4424,Data Center,2024-02-18,2024-03-19,54200.0,B22-DC
MTR-4425,Car Park,2024-02-18,2024-03-19,340.5,B19-E
MTR-4426,Canteen,2024-02-20,2024-03-21,890.0,B19-E
MTR-4427,Server Room,2024-02-18,2024-03-19,bad_kwh,B22-DC
MTR-4428,Reception,2024-02-18,2024-03-19,210.0,B19-E"""

TRAVEL_SAMPLE = """trip_id,traveler_id,type,origin,destination,date,cabin_class,nights,city,distance_km
T-8821,EMP-042,flight,BOM,LHR,2024-03-05,economy,,,
T-8822,EMP-042,hotel,,,2024-03-06,,,3,London
T-8823,EMP-042,ground,,,2024-03-09,,,,45
T-8824,EMP-019,flight,DEL,DXB,2024-03-07,business,,,
T-8825,EMP-019,flight,DXB,JFK,2024-03-08,business,,,
T-8826,EMP-033,flight,BOM,SIN,2024-03-10,economy,,,
T-8827,EMP-033,hotel,,,2024-03-11,,,2,Singapore
T-8828,EMP-011,flight,BOM,XYZ,2024-03-12,economy,,,
T-8829,EMP-044,flight,DEL,FRA,2024-03-15,economy_plus,,,
T-8830,EMP-044,hotel,,,2024-03-16,,,4,Frankfurt"""

class Command(BaseCommand):
    help = 'Seed demo tenant and sample emission records'

    def handle(self, *args, **kwargs):
        if not User.objects.filter(username='admin').exists():
            User.objects.create_superuser('admin', 'admin@breatheesg.com', 'admin123')
            self.stdout.write('Created superuser admin / admin123')

        tenant, created = Tenant.objects.get_or_create(
            slug='acme-corp', defaults={'name': 'ACME Corporation'}
        )
        self.stdout.write(f'Tenant: {tenant.name} (id={tenant.id})')
        IngestionBatch.objects.filter(tenant=tenant).delete()

        SCOPE_FOR = {'sap': '1', 'utility': '2', 'travel': '3'}
        for source_type, csv_text, parser in [
            ('sap', SAP_SAMPLE, parse_sap),
            ('utility', UTILITY_SAMPLE, parse_utility),
            ('travel', TRAVEL_SAMPLE, parse_travel),
        ]:
            batch = IngestionBatch.objects.create(
                tenant=tenant, source_type=source_type,
                filename=f'sample_{source_type}.csv', status='processing',
            )
            results = parser(csv_text)
            ok = err = 0
            for r in results:
                if r['status'] == 'error':
                    err += 1
                    EmissionRecord.objects.create(
                        tenant=tenant, batch=batch,
                        scope=SCOPE_FOR[source_type], category='parse_error',
                        activity_date=timezone.now().date(), quantity=0, unit='',
                        raw_data=r.get('raw', {}), source_row_number=r.get('row_num'),
                        status='suspicious', notes=r.get('error', ''),
                    )
                else:
                    ok += 1
                    rd = r['record_data']
                    EmissionRecord.objects.create(
                        tenant=tenant, batch=batch,
                        scope=rd['scope'], category=rd['category'],
                        activity_date=rd['activity_date'], quantity=rd['quantity'], unit=rd['unit'],
                        quantity_original=rd.get('quantity_original'),
                        unit_original=rd.get('unit_original', ''),
                        facility_or_cost_center=rd.get('facility_or_cost_center', ''),
                        notes=rd.get('notes', ''), raw_data=r['raw'],
                        source_row_number=r.get('row_num'),
                        status='suspicious' if r['status'] == 'suspicious' else 'pending',
                    )
            batch.status = 'done'; batch.total_rows = len(results)
            batch.parsed_rows = ok; batch.failed_rows = err; batch.save()
            self.stdout.write(f'  {source_type}: {ok} ok, {err} errors')

        self.stdout.write(self.style.SUCCESS(f'\nSeed complete. Tenant ID: {tenant.id}'))

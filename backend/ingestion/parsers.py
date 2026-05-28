"""
Parsers for the three data sources.
Each parser takes raw CSV text and returns a list of dicts ready for EmissionRecord creation.
"""
import csv
import io
import re
from datetime import datetime, date
from decimal import Decimal, InvalidOperation


# ── unit conversion helpers ──────────────────────────────────────────────────

FUEL_TO_LITRES = {
    'L': Decimal('1'), 'l': Decimal('1'), 'liter': Decimal('1'), 'litre': Decimal('1'),
    'GAL': Decimal('3.78541'), 'gal': Decimal('3.78541'), 'gallon': Decimal('3.78541'),
    'M3': Decimal('1000'), 'm3': Decimal('1000'), 'KG': Decimal('1.15'), 'kg': Decimal('1.15'),
}

ELECTRICITY_TO_KWH = {
    'kwh': Decimal('1'), 'KWH': Decimal('1'),
    'mwh': Decimal('1000'), 'MWH': Decimal('1000'),
    'gwh': Decimal('1000000'), 'GWH': Decimal('1000000'),
}

# SAP German→English column header map
SAP_HEADER_MAP = {
    'buchungsdatum': 'posting_date',
    'werk': 'plant',
    'material': 'material',
    'menge': 'quantity',
    'einheit': 'unit',
    'kostenstelle': 'cost_center',
    'materialkurztext': 'material_description',
    'belegdatum': 'document_date',
    'lieferant': 'vendor',
    'betrag': 'amount',
    # English pass-through
    'posting_date': 'posting_date',
    'plant': 'plant',
    'quantity': 'quantity',
    'unit': 'unit',
    'cost_center': 'cost_center',
}

FUEL_MATERIALS = {'diesel', 'petrol', 'gasoline', 'natural_gas', 'lpg', 'fuel_oil', 'hfo', 'lng'}


def parse_date(val):
    """Try multiple date formats common in SAP and utility exports."""
    for fmt in ('%d.%m.%Y', '%Y-%m-%d', '%m/%d/%Y', '%d/%m/%Y', '%Y%m%d'):
        try:
            return datetime.strptime(val.strip(), fmt).date()
        except (ValueError, AttributeError):
            continue
    return None


def safe_decimal(val):
    try:
        cleaned = str(val).replace(',', '.').replace(' ', '')
        return Decimal(cleaned)
    except (InvalidOperation, TypeError):
        return None


# ── SAP flat-file parser ─────────────────────────────────────────────────────

def parse_sap(csv_text):
    """
    Parses SAP flat file / OData CSV export.
    Handles German headers, DD.MM.YYYY dates, comma-as-decimal, inconsistent units.
    Returns list of {status, record_data, raw, row_num, error}
    """
    results = []
    reader = csv.DictReader(io.StringIO(csv_text.strip()), delimiter=',')

    # Normalise headers
    raw_headers = reader.fieldnames or []
    header_map = {h: SAP_HEADER_MAP.get(h.lower().strip(), h.lower().strip()) for h in raw_headers}

    for i, row in enumerate(reader, start=2):
        normalised = {header_map[k]: v.strip() for k, v in row.items() if k in header_map}
        raw = dict(row)
        errors = []

        activity_date = parse_date(normalised.get('posting_date', ''))
        if not activity_date:
            errors.append(f"Cannot parse date: {normalised.get('posting_date')}")

        qty_raw = safe_decimal(normalised.get('quantity'))
        if qty_raw is None:
            errors.append(f"Cannot parse quantity: {normalised.get('quantity')}")

        unit_raw = (normalised.get('unit') or '').strip()
        conversion = FUEL_TO_LITRES.get(unit_raw)
        if conversion is None:
            errors.append(f"Unknown unit: {unit_raw}")

        material = (normalised.get('material') or '').lower().strip()
        if not material:
            errors.append("Missing material code")

        if errors:
            results.append({'status': 'error', 'error': '; '.join(errors), 'raw': raw, 'row_num': i})
            continue

        qty_normalised = qty_raw * conversion

        # Flag suspicious: extremely large or negative quantities
        suspicious = qty_normalised < 0 or qty_normalised > Decimal('500000')

        results.append({
            'status': 'suspicious' if suspicious else 'ok',
            'raw': raw,
            'row_num': i,
            'record_data': {
                'scope': '1',
                'category': material,
                'activity_date': activity_date,
                'quantity': qty_normalised,
                'unit': 'L',
                'quantity_original': qty_raw,
                'unit_original': unit_raw,
                'facility_or_cost_center': normalised.get('cost_center', ''),
                'notes': normalised.get('material_description', ''),
            }
        })

    return results


# ── Utility / electricity parser ─────────────────────────────────────────────

def parse_utility(csv_text):
    """
    Parses utility portal CSV exports.
    Handles billing periods that don't align with calendar months, kWh/MWh variation.
    """
    results = []
    reader = csv.DictReader(io.StringIO(csv_text.strip()))

    for i, row in enumerate(reader, start=2):
        raw = dict(row)
        errors = []

        # Normalise keys
        norm = {k.lower().strip().replace(' ', '_'): v.strip() for k, v in row.items()}

        billing_start = parse_date(norm.get('billing_start') or norm.get('start_date') or '')
        billing_end = parse_date(norm.get('billing_end') or norm.get('end_date') or '')
        if not billing_start or not billing_end:
            errors.append(f"Cannot parse billing period")

        usage_raw_key = next((k for k in norm if 'usage' in k or 'kwh' in k or 'consumption' in k), None)
        usage_raw = safe_decimal(norm.get(usage_raw_key)) if usage_raw_key else None
        if usage_raw is None:
            errors.append(f"Cannot parse usage quantity")

        unit_raw = 'kwh'
        for k, v in norm.items():
            if 'unit' in k:
                unit_raw = v.lower()
                break
        if usage_raw_key and 'mwh' in usage_raw_key.lower():
            unit_raw = 'mwh'

        conversion = ELECTRICITY_TO_KWH.get(unit_raw, Decimal('1'))

        meter_id = norm.get('meter_id') or norm.get('meter') or ''

        if errors:
            results.append({'status': 'error', 'error': '; '.join(errors), 'raw': raw, 'row_num': i})
            continue

        qty_normalised = usage_raw * conversion
        suspicious = qty_normalised < 0 or qty_normalised > Decimal('2000000')

        # Use billing start as activity date; note the full period in notes
        results.append({
            'status': 'suspicious' if suspicious else 'ok',
            'raw': raw,
            'row_num': i,
            'record_data': {
                'scope': '2',
                'category': 'electricity',
                'activity_date': billing_start,
                'quantity': qty_normalised,
                'unit': 'kWh',
                'quantity_original': usage_raw,
                'unit_original': unit_raw.upper(),
                'facility_or_cost_center': meter_id,
                'notes': f"Billing period: {billing_start} to {billing_end}. Tariff: {norm.get('tariff_code', 'N/A')}",
            }
        })

    return results


# ── Travel / Concur parser ───────────────────────────────────────────────────

AIRPORT_COORDS = {
    'BOM': (19.0896, 72.8656), 'DEL': (28.5562, 77.1000),
    'LHR': (51.4700, -0.4543), 'JFK': (40.6413, -73.7781),
    'DXB': (25.2532, 55.3657), 'SIN': (1.3644, 103.9915),
    'FRA': (50.0379, 8.5622),  'CDG': (49.0097, 2.5479),
    'ORD': (41.9742, -87.9073), 'LAX': (33.9425, -118.4081),
    'HKG': (22.3080, 113.9185), 'NRT': (35.7653, 140.3861),
    'SYD': (-33.9461, 151.1772), 'MEL': (-37.6733, 144.8430),
    'BLR': (13.1986, 77.7066),  'HYD': (17.2403, 78.4294),
    'MAA': (12.9900, 80.1693),  'CCU': (22.6542, 88.4467),
    'BKK': (13.6811, 100.7472), 'KUL': (2.7456, 101.7099),
    'MUC': (48.3537, 11.7750),  'AMS': (52.3105, 4.7683),
    'YYZ': (43.6777, -79.6248), 'GRU': (-23.4356, -46.4731),
}

CABIN_EMISSION_FACTORS = {
    'economy': Decimal('0.255'),      # kg CO2e per km
    'economy_plus': Decimal('0.357'),
    'business': Decimal('0.829'),
    'first': Decimal('1.020'),
    'unknown': Decimal('0.255'),
}

HOTEL_EMISSION_FACTOR = Decimal('20.6')  # kg CO2e per room-night (global average)
GROUND_EMISSION_FACTOR = Decimal('0.21')  # kg CO2e per km (taxi/rental car average)


def haversine_km(lat1, lon1, lat2, lon2):
    from math import radians, sin, cos, sqrt, atan2
    R = 6371
    lat1, lon1, lat2, lon2 = map(radians, [lat1, lon1, lat2, lon2])
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = sin(dlat/2)**2 + cos(lat1)*cos(lat2)*sin(dlon/2)**2
    return R * 2 * atan2(sqrt(a), sqrt(1-a))


def parse_travel(csv_text):
    """
    Parses Concur/Navan-style corporate travel CSV.
    Handles flights (airport codes → distance), hotels (nights), ground transport.
    """
    results = []
    reader = csv.DictReader(io.StringIO(csv_text.strip()))

    for i, row in enumerate(reader, start=2):
        raw = dict(row)
        norm = {k.lower().strip().replace(' ', '_'): (v.strip() if v else '') for k, v in row.items()}
        errors = []

        trip_type = (norm.get('type') or norm.get('travel_type') or norm.get('category') or '').lower()
        if not trip_type:
            errors.append("Missing travel type")

        travel_date = parse_date(norm.get('date') or norm.get('travel_date') or norm.get('departure_date') or '')
        if not travel_date:
            errors.append("Cannot parse travel date")

        if errors:
            results.append({'status': 'error', 'error': '; '.join(errors), 'raw': raw, 'row_num': i})
            continue

        if 'flight' in trip_type or 'air' in trip_type:
            origin = (norm.get('origin') or norm.get('from') or norm.get('departure') or '').upper()
            dest = (norm.get('destination') or norm.get('to') or norm.get('arrival') or '').upper()
            cabin = (norm.get('cabin_class') or norm.get('class') or 'economy').lower().strip()
            cabin_key = cabin if cabin in CABIN_EMISSION_FACTORS else 'unknown'

            if origin in AIRPORT_COORDS and dest in AIRPORT_COORDS:
                coords_o = AIRPORT_COORDS[origin]
                coords_d = AIRPORT_COORDS[dest]
                dist_km = Decimal(str(round(haversine_km(*coords_o, *coords_d), 1)))
            else:
                dist_km = safe_decimal(norm.get('distance_km') or norm.get('distance') or '')
                if dist_km is None:
                    results.append({'status': 'error', 'error': f"Unknown airport codes: {origin}→{dest}", 'raw': raw, 'row_num': i})
                    continue

            factor = CABIN_EMISSION_FACTORS[cabin_key]
            # radiative forcing multiplier x1.9 for high-altitude flights
            co2e_kg = dist_km * factor * Decimal('1.9')

            results.append({
                'status': 'ok',
                'raw': raw,
                'row_num': i,
                'record_data': {
                    'scope': '3',
                    'category': f'flight_{cabin_key}',
                    'activity_date': travel_date,
                    'quantity': co2e_kg,
                    'unit': 'kg CO2e',
                    'quantity_original': dist_km,
                    'unit_original': 'km',
                    'facility_or_cost_center': norm.get('traveler_id') or norm.get('employee_id') or '',
                    'notes': f"{origin}→{dest} ({dist_km} km, {cabin_key}). EF: {factor} kg/km × 1.9 RF",
                }
            })

        elif 'hotel' in trip_type or 'accommodation' in trip_type:
            nights_raw = safe_decimal(norm.get('nights') or norm.get('duration_nights') or '1')
            nights = nights_raw or Decimal('1')
            co2e_kg = nights * HOTEL_EMISSION_FACTOR
            city = norm.get('city') or norm.get('destination') or ''

            results.append({
                'status': 'ok',
                'raw': raw,
                'row_num': i,
                'record_data': {
                    'scope': '3',
                    'category': 'hotel',
                    'activity_date': travel_date,
                    'quantity': co2e_kg,
                    'unit': 'kg CO2e',
                    'quantity_original': nights,
                    'unit_original': 'nights',
                    'facility_or_cost_center': norm.get('traveler_id') or '',
                    'notes': f"{nights} nights in {city}. EF: {HOTEL_EMISSION_FACTOR} kg CO2e/night",
                }
            })

        elif 'ground' in trip_type or 'taxi' in trip_type or 'car' in trip_type or 'rail' in trip_type:
            dist_km = safe_decimal(norm.get('distance_km') or norm.get('distance') or '')
            if dist_km is None:
                results.append({'status': 'error', 'error': "Ground transport missing distance", 'raw': raw, 'row_num': i})
                continue
            co2e_kg = dist_km * GROUND_EMISSION_FACTOR

            results.append({
                'status': 'ok',
                'raw': raw,
                'row_num': i,
                'record_data': {
                    'scope': '3',
                    'category': 'ground_transport',
                    'activity_date': travel_date,
                    'quantity': co2e_kg,
                    'unit': 'kg CO2e',
                    'quantity_original': dist_km,
                    'unit_original': 'km',
                    'facility_or_cost_center': norm.get('traveler_id') or '',
                    'notes': f"{dist_km} km ground. EF: {GROUND_EMISSION_FACTOR} kg/km",
                }
            })
        else:
            results.append({'status': 'error', 'error': f"Unknown travel type: {trip_type}", 'raw': raw, 'row_num': i})

    return results

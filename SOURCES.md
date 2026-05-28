# SOURCES.md — Real-World Format Research

## Source 1: SAP Fuel & Procurement

### What I researched

SAP has multiple ways to export material movement data. The most relevant transactions for fuel and procurement are:

- **MB51** (Material Document List) — shows all goods movements (GI/GR) by material, plant, and date
- **ME2M** (Purchase Orders by Material) — shows procurement orders with quantities and vendors  
- **MM60** (Inventory Turnover) — aggregated consumption statistics

Exports from these transactions produce flat-file CSVs (tab or comma-delimited) via SAP's ALV grid export. The column headers reflect the SAP system language (SY-LANGU). German-language SAP systems produce German headers.

**Key real-world characteristics learned:**
- Dates are DD.MM.YYYY in German locale, YYYY-MM-DD in English
- Quantities use comma as decimal separator in German locale (450,5 not 450.5) — though CSV exports often convert this
- Unit of measure codes are SAP internal: `L` (litres), `M3` (cubic metres), `KG` (kilograms), `GAL` (US gallons), `ST` (pieces)
- Plant codes (Werk) are 4-character codes meaningful only with a master data lookup table (e.g. `PL01` = London Plant)
- Material codes are alphanumeric strings that require a material master lookup for descriptions

**Common German headers encountered:**
- Buchungsdatum = Posting date
- Werk = Plant
- Material = Material (same in English)
- Menge = Quantity
- Einheit = Unit of measure
- Kostenstelle = Cost centre
- Materialkurztext = Material short text (description)
- Belegdatum = Document date
- Lieferant = Vendor/Supplier

### What the sample data looks like and why

```csv
Buchungsdatum,Werk,Material,Menge,Einheit,Kostenstelle,Materialkurztext
15.03.2024,PL01,DIESEL,450.5,L,CC-OPS-01,Diesel Fuel
17.03.2024,PL02,NATURAL_GAS,1200,M3,CC-UTIL-03,Natural Gas
19.03.2024,PL03,DIESEL,9999999,L,CC-OPS-04,Suspicious Large Value
22.03.2024,PL01,DIESEL,bad_value,L,CC-OPS-01,Parse Error Row
```

The sample deliberately includes:
- German headers (realistic)
- DD.MM.YYYY dates (realistic)
- Mixed fuel types with different units
- A suspiciously large quantity (triggers the anomaly flag)
- A non-numeric quantity (tests parse error handling)
- Multiple plants and cost centres (realistic — large clients have dozens)

### What would break in a real deployment

1. **Plant code lookups**: Plant codes like `PL01` mean nothing without the SAP plant master table. A real integration needs a plant→site mapping loaded separately, or the client must provide it as a reference file.
2. **Material master codes**: `DIESEL` is a simplified example. Real SAP material codes are things like `000000000000000123`. The material description requires a join to the material master (MM60 or a separate export).
3. **Split deliveries and reversals**: SAP records both goods receipts (positive Menge) and goods returns (negative Menge). Our parser handles negatives as suspicious, but a real system must match reversals to original movements.
4. **IDoc vs flat file**: Large enterprise clients may insist on IDoc format for SAP integrations (it's what their Basis team knows). IDoc is XML-like and structured very differently — it would require a separate parser entirely.
5. **Character encoding**: SAP exports in CP1252 or Latin-1 on older systems. Our parser reads UTF-8 and uses `errors='replace'` as a fallback, which may silently mangle special characters in material descriptions.

---

## Source 2: Utility Portal — Electricity

### What I researched

Most large utilities in the UK and US offer web portals with CSV download functionality:

- **UK**: British Gas Business, EDF Energy, E.ON, Octopus Energy for Business — all offer portal CSV exports
- **US**: PG&E, ConEd, National Grid — similar portal exports; some support Green Button (ESPI XML standard)
- **India**: MSEDCL, BESCOM, TATA Power — CSV exports available but less standardised

The **Green Button** standard (US) defines a common XML format for electricity data. However, most facilities teams don't use the API — they log in and click "Download CSV." That's the shape we target.

**Key real-world characteristics learned:**
- Billing periods don't align to calendar months. A typical bill covers a 28–35 day window starting on the last meter read date.
- Large facilities have multiple meters per building (main supply, sub-metering for HVAC, lighting, data centre)
- Units vary: small offices report in kWh, industrial sites in MWh or even GWh
- Tariff codes appear on bills but mean different things per utility (time-of-use, flat rate, demand-based)
- "Estimated" vs "actual" meter reads are often mixed in the same export

### What the sample data looks like and why

```csv
meter_id,service_address,billing_start,billing_end,usage_kwh,tariff_code
MTR-4421,Building A 1st Floor,2024-02-18,2024-03-19,4821.3,B19-E
MTR-4423,Building B Warehouse,2024-02-15,2024-03-14,18750.0,B20-I
MTR-4424,Data Center,2024-02-18,2024-03-19,54200.0,B22-DC
MTR-4427,Server Room,2024-02-18,2024-03-19,bad_kwh,B22-DC
```

Includes: multiple meters per site (realistic), billing periods that don't align (MTR-4423 starts 3 days earlier), a data centre with very high consumption (realistic — DCs consume 10–20× office electricity), a bad value row (tests error handling).

### What would break in a real deployment

1. **Estimated reads**: Some billing periods contain estimated consumption (no actual meter read). These should be flagged differently from actuals. Our parser doesn't distinguish.
2. **Billing period pro-ration**: If a client's reporting year ends December 31 but a billing period runs December 15 – January 14, we're attributing January consumption to the current year. A proper system would split the record across periods.
3. **MWh vs kWh column detection**: Our heuristic checks column names for 'kwh' or 'mwh'. A utility that names the column "Net Consumption" with a separate unit column would need different logic.
4. **PDF bills**: Some utility portals only offer PDF, not CSV. pdfplumber can extract tables but breaks with any layout change. We deliberately avoided this complexity.
5. **Grid emission factors**: We store kWh consumed, not CO2e. Converting kWh to CO2e requires a grid emission factor (kg CO2e/kWh) that varies by country, region, and year. This conversion happens at reporting time using external reference data.

---

## Source 3: Corporate Travel — Concur/Navan

### What I researched

**Concur Travel** (SAP Concur): Market leader in enterprise travel expense management. Offers an API (v4 REST) and CSV/Excel export from the reporting module. The standard travel report includes expense type, traveler, dates, origin/destination for flights, cost.

**Navan** (formerly TripActions): Newer competitor to Concur. Also offers CSV exports and an API. CSV format is similar to Concur.

**What the reports actually contain:**
- Trip ID, expense report ID
- Traveler name and employee ID
- Travel type: Air, Hotel, Car, Rail
- For flights: departure airport, arrival airport, departure date, cabin class (Economy/Business/First)
- For hotels: check-in date, check-out date, city, hotel name, number of nights
- For ground: pick-up/drop-off, distance (sometimes), cost
- Booking cost in local currency

**Key gap**: Distances are not included in flight records — only airport codes. Emission calculations require either great-circle distance (what we calculate) or a reference to an ICAO standard route distance.

**ICAO carbon calculator methodology** uses:
1. Great-circle distance between airports
2. × a detour factor (1.08 for short-haul, 1.05 for long-haul)
3. × passenger load factor
4. × cabin class premium
5. × radiative forcing multiplier (controversial; we apply 1.9×)

### What the sample data looks like and why

```csv
trip_id,traveler_id,type,origin,destination,date,cabin_class,nights,city,distance_km
T-8821,EMP-042,flight,BOM,LHR,2024-03-05,economy,,,
T-8822,EMP-042,hotel,,,2024-03-06,,,3,London
T-8824,EMP-019,flight,DEL,DXB,2024-03-07,business,,,
T-8828,EMP-011,flight,BOM,XYZ,2024-03-12,economy,,,
```

Includes: mix of flight/hotel/ground types, business vs economy class, Indian origin airports (realistic for this client profile), an unknown airport code XYZ (tests error handling), a connected trip (EMP-042 flies to London then stays 3 nights).

### What would break in a real deployment

1. **Airport code coverage**: Our lookup table covers 24 airports. A client with global travel would immediately hit airports not in the table. Need to integrate OurAirports open dataset (~28,000 airports) or a commercial aviation data API.
2. **Multi-leg flights booked as one ticket**: A BOM→DXB→LHR itinerary might appear as one row with origin=BOM, destination=LHR, not two rows. Our parser would calculate direct BOM→LHR distance, understating the actual route.
3. **Train vs car vs taxi for ground transport**: We treat all ground as 0.21 kg CO2e/km (car/taxi average). A rail journey has far lower emissions (~0.041 kg CO2e/km for UK rail). The `type` field would need sub-types.
4. **Currency and cost data**: We ignore cost entirely. A spend-based Scope 3 calculation (Category 6) would use cost × spend-based EF as an alternative to activity-based calculation. Storing cost would unlock this.
5. **Personal vs business travel**: Concur exports may include personal bookings made through the corporate portal. These should be excluded from Scope 3 reporting but the field to distinguish them varies by platform configuration.

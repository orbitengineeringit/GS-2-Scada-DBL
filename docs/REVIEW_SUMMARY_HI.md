# DBL Gandhisagar OHT WebSCADA — Review Summary (Hindi / Hinglish)

## Kya banega

Yeh **Dilip Buildcon Limited (DBL), Gandhisagar Package, Dist. Neemuch** ka naya **sirf OHT-monitoring** WebSCADA hoga. Old AMRUT 2.0 project ka brand/flow directly copy nahi hoga; attached images se UI inspiration lekar original premium blue-white design banega. Desktop ke saath Android/iPhone ke chhote browsers mein bhi kaam karega; light aur dark theme dono rahenge.

**12 OHT × 3 physical instruments = 36 instruments**, lekin flow-meter se `Flow Rate + Totalizer` dono aayenge, isliye **4 live metrics per OHT = 48 logical readings**. Chaar metrics: `Level (%)`, `Chlorine (mg/L)`, `Flow (m³/h)`, `Totalizer (m³)`.

## Screen flow

`URL → Secure Login → Home (large animated average OHT hero + fleet trends) → Explore 12 OHTs (12 mini cards + circular level gauge) → OHT-01..12 individual detail (default Process SVG simulation/mimic)`. Header se `Trends`, `Alarms`, `Historical Data` directly accessible rahenge.

- **Login:** Gandhisagar sunset dam + DBL identity visual; actual username/password secret server par hashed rahega.
- **Home:** live fleet average sirf fresh sensors se; 12 tank overview CTA; summary graphs. No data aaye to fake graph nahi.
- **12-card OHT page:** tank miniature, circular percentage gauge, chlorine, flow, totalizer, time-since-last-data, faults; card click se us tank ka detailed process.
- **Process:** tank real sensor level ke hisab se bharega/khali hoga; valid measured flow hone par water-flow animation; last sample purana hone par animation stop. No pump/FCV operations without actual instrument.
- **Trends:** Realtime/Historical, sensor selector, ranges, min/max/average and rate-of-change, live chart.
- **Alarms:** 4 summary cards, event timeline/filter, active/clear/ack statuses and historical audit. Alarm settings site engineer approve karega.
- **History:** Today, Yesterday, 7 days, 1 month, Custom; filter select kiye gaye date ke andar hours/days ke hisab se; server-side pagination; same filter ka beautifully formatted Excel; larger exports mein streaming/progress.

## Important engineering design

`RTU JSON → MQTT broker → always-on Node Gateway → authenticated WebSocket → React UI`. History ke liye gateway data ko minute/hour aggregation mein Supabase PostgreSQL par save karega; frontend live update ke liye database poll nahi karega.

**Practical reality:** absolute zero latency ya ek second mein arbitrary years ka Excel download guarantee nahi hota. Architecture minimum overhead aur measured targets ke liye optimize hai. Offline/stale/invalid values clear label ke saath hongi; real zero ko unavailable zero nahi samjhenge.

`broker.hivemq.com:1883` **public/testing broker** hai. Real water infrastructure ke production use ke liye private authenticated **TLS MQTT** required hai. Supabase Free ka database limit/retention bhi dhyan me rakhna hoga.

## Review ke 6 important answers

1. **RTU topic aur JSON:** har OHT ka exact MQTT topic kya hoga? RTU ek combined JSON dega ya alag metric topics?
2. **Level calibration:** RTU level percent bhejega ya meter/cm? Har OHT ki tank height/capacity kya hai?
3. **Chlorine:** free residual chlorine ya total chlorine? Engineering approved high/low limits?
4. **Flow direction:** measured flow inlet hai ya outlet? Totalizer kab reset hota hai?
5. **OHT names:** 12 tanks ka official site/ward label kya hoga? Filhal OHT-01…OHT-12.
6. **Deployment:** private broker aur persistent Node.js host kaun sa? Historical data exactly kitne mahine/saal retain karna hai?

## Antigravity ko kaise dena hai

ZIP extract karke Antigravity workspace mein files ke sath `.agents/skills` folder rakhen. Phir 10 screenshots attach karen aur `ANTIGRAVITY_START_PROMPT.md` poora paste karen. Agent ko acceptance IDs **A01–A20** check karne ki mandatory instructions already likhi hui hain; bina pass/fail evidence project complete nahi maana jayega.

**Review status:** PRD taiyar hai; yeh planning pack hai, application ka source code nahi. Project owner ke changes ko PRD mein edit karne ke baad Antigravity implementation start karna best rahega.

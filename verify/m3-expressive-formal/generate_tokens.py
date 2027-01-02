#!/usr/bin/env python3
"""Read exact upstream generated Kotlin, emit decimal-preserving manifest + AnTT definitions."""
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
import hashlib, json, re
ROOT=Path(__file__).parent
p=ROOT/'official/TypeScaleTokens.kt'
values=defaultdict(dict)
for name, metric, value in re.findall(r'inline val (\w+?)(Font|LineHeight|Size|Tracking|Weight):[^\n]+\n\s*get\(\) = ([^\n]+)',p.read_text()):
    values[name][metric]=value
assert len(values)==30 and all(set(x)=={'Font','LineHeight','Size','Tracking','Weight'} for x in values.values())
weights={'Regular':400,'Medium':500,'Semibold':600,'Bold':700}
rows={}
for role,x in sorted(values.items()):
    metric=lambda m: Decimal(x[m].removesuffix('.sp'))
    rows[role]={'sizeSp':str(metric('Size')),'lineHeightSp':str(metric('LineHeight')),'trackingSp':str(metric('Tracking')),'weight':weights[x['Weight'].split('Weight')[-1]],'typefaceToken':x['Font'].split('.')[-1]}
    assert all(Decimal(rows[role][m])*100==int(Decimal(rows[role][m])*100) for m in ['sizeSp','lineHeightSp','trackingSp'])
(ROOT/'official/typography.json').write_text(json.dumps({'upstreamCommit':'3421d75124e71073f5aacf5746f8840e1835159f','version':'41.1.19','inputSha256':hashlib.sha256(p.read_bytes()).hexdigest(),'roles':rows},indent=2)+'\n')
s=['-- Generated from exact Google AndroidX TypeScaleTokens.kt; 100 units/sp.','-- Tracking is signed by a separate Boolean (true = negative).','from std.Nat use ℕ','from std.Bool use Bool, true, false','from std.Path use refl, ◌≡◌','','pub record Metrics : Type 0 where','  pub size : ℕ','  pub lead : ℕ','  pub trackingMagnitude : ℕ','  pub trackingNegative : Bool','  pub weight : ℕ','','pub data Role : Type 0 where']
s += ['  '+role[0].lower()+role[1:]+' : Role' for role in rows]
s += ['', 'abbrev pub official : Role → Metrics']
for role,v in rows.items():
    name=role[0].lower()+role[1:]; a,b,c=(int(100*Decimal(v[k])) for k in ['sizeSp','lineHeightSp','trackingSp']); s.append(f'official {name} = record {{ size = {a}; lead = {b}; trackingMagnitude = {abs(c)}; trackingNegative = {str(c<0).lower()}; weight = {v["weight"]} }}')
s += ['', '-- A source adapter must independently supply actual measured metrics; this type does not infer them.', 'abbrev pub Conforms : Role → Metrics → Type 0', 'Conforms r observed = observed ≡ official r', '', 'pub officialFixtureValid : (r : Role) → Conforms r (official r)', 'officialFixtureValid r = refl']
s += ['', 'pub data Family : Type 0 where', '  brand plain : Family', '', 'abbrev pub officialFamily : Role → Family']
for role,v in rows.items():
    s.append('officialFamily '+role[0].lower()+role[1:]+' = '+v['typefaceToken'].lower())
(ROOT/'model/src/Tokens.antt').write_text('\n'.join(s)+'\n')
print(f'Extracted {len(rows)} exact roles; {len(rows)*5} official fields')

#!/usr/bin/env python3
"""Read-only comparison of the public numeric reference model and pinned tokens.

This intentionally does not read or certify any live renderer or private checkout.
The fixture is a self-contained reference for the formal statements, not application data.
"""
from decimal import Decimal
from pathlib import Path
import hashlib
import json
import re

ROOT = Path(__file__).parent
OFFICIAL = ROOT / 'official'


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


for line in (OFFICIAL / 'SHA256SUMS').read_text().splitlines():
    expected, relative = line.split('  ', 1)
    require(digest(ROOT / relative) == expected, f'Upstream token fingerprint drift: {relative}')

manifest = json.loads((OFFICIAL / 'typography.json').read_text())
require(manifest['inputSha256'] == digest(OFFICIAL / 'TypeScaleTokens.kt'), 'Official manifest token fingerprint drift')
observed = json.loads((ROOT / 'fixtures/numeric-declarations.json').read_text())
require(observed['typefaces']['brand'] == 'Manrope Variable' and observed['typefaces']['plain'] == 'DM Sans Variable', 'Unauthorized typeface substitution')
roles = manifest['roles']
# Derive expected metrics from Kotlin again, rather than trusting a mutable JSON file.
upstream_roles = {}
for name, metric, value in re.findall(r'inline val (\w+?)(Font|LineHeight|Size|Tracking|Weight):[^\n]+\n\s*get\(\) = ([^\n]+)', (OFFICIAL/'TypeScaleTokens.kt').read_text()):
    upstream_roles.setdefault(name, {})[metric] = value
weights = {'Regular': 400, 'Medium': 500, 'Semibold': 600, 'Bold': 700}
require(set(upstream_roles) == set(roles), 'Official role manifest differs from Kotlin role universe')
for name, values in upstream_roles.items():
    ref = roles[name]
    for metric, field in [('Size','sizeSp'), ('LineHeight','lineHeightSp'), ('Tracking','trackingSp')]:
        require(Decimal(values[metric].removesuffix('.sp')) == Decimal(ref[field]), f'Official metric manifest drift: {name}.{field}')
    require(weights[values['Weight'].split('Weight')[-1]] == ref['weight'], f'Official weight manifest drift: {name}')
    require(values['Font'].split('.')[-1] == ref['typefaceToken'], f'Official family class manifest drift: {name}')
actual = {}
for base, declaration in observed['typescale'].items():
    name = ''.join(word.title() for word in base.split('-'))
    for suffix in ('', 'Emphasized'):
        actual[name + suffix] = {
            'sizeSp': str(declaration['size']),
            'lineHeightSp': str(declaration['lineHeight']),
            'trackingSp': str(declaration['tracking']),
            'weight': declaration['emphasizedWeight' if suffix else 'weight'],
            'typefaceToken': declaration['family'].title(),
        }
require(set(roles) == set(actual), 'Role universe changed; regenerate and review the formal model')
source_table = (ROOT / 'model/src/Source19.antt').read_text()
official_table = (ROOT / 'model/src/Tokens.antt').read_text()
failures = []
for role, values in sorted(actual.items()):
    for field, value in values.items():
        reference = roles[role][field]
        if (value != reference if field == 'typefaceToken' else Decimal(str(value)) != Decimal(str(reference))):
            failures.append(f'{role}.{field}: actual {value}, reference {reference}')
    name = role[0].lower() + role[1:]
    size, lead, tracking = (int(100 * Decimal(values[k])) for k in ('sizeSp', 'lineHeightSp', 'trackingSp'))
    line = f'declared {name} = record {{ size = {size}; lead = {lead}; trackingMagnitude = {abs(tracking)}; trackingNegative = {str(tracking < 0).lower()}; weight = {values["weight"]} }}'
    require(line.replace('declared ', 'official ', 1) in official_table.splitlines(), f'Official metric proof literal drift: {role}')
    family = values['typefaceToken'].lower()
    require(f'declaredFamily {name} = {family}' in source_table.splitlines() and f'officialFamily {name} = {roles[role]["typefaceToken"].lower()}' in official_table.splitlines(), f'Font-role proof literal drift: {role}')
    require(line in source_table.splitlines(), f'Observed role is no longer represented in Source19.antt: {role}')
require(not failures, '\n'.join(failures))
print(f'Reference declaration fixture against official tokens: {len(roles)} roles, {len(roles)*5} fields, zero mismatches; Source19 proof literals match.')
print('Fonts compared only by Brand/Plain token classes; customized font families are a narrow exception, not the original font binaries.')
print('Verdict scope: declaration comparison only. AnTT and Rattle proof acceptance is NOT checked by this command.')

# Read the exact upstream generated declarations independently of the proof literals.
def upstream(file, key):
    pattern = r'(?:inline\s+)?val\s+' + re.escape(key) + r'(?::[^\n=]+)?\s*(?:\n\s*get\(\))?\s*=\s*(.*)'
    result = re.search(pattern, (OFFICIAL / file).read_text())
    require(result is not None, f'Official token missing: {file}:{key}')
    return result[1].strip()


def number(value):
    match = re.search(r'-?\d+(?:\.\d+)?', value)
    require(match is not None, f'Non-numeric token: {value}')
    return Decimal(match[0])


def measurement(name):
    return number(upstream('MeasurementTokens.kt', name))


def shape(name):
    return number(upstream('ShapeTokens.kt', 'CornerValue' + name))


def resolve(value):
    if value.startswith('MeasurementTokens.'):
        return measurement(value.split('.')[1])
    if value.startswith('ShapeKeyTokens.Corner'):
        return shape(value.removeprefix('ShapeKeyTokens.Corner'))
    return number(value)


def list_value(name):
    return resolve(upstream('ListTokens.kt', name))


shape_values = observed['shape']
layout = observed['layout']
space = observed['spacing']
component_table = (ROOT / 'model/src/Components.antt').read_text().splitlines()
comparisons = []


def compare(name, actual, reference):
    same = Decimal(str(actual)) == Decimal(str(reference))
    proof_line = f'pub {name} : sameNat {int(actual)} {int(reference)} ≡ {str(same).lower()}'
    require(proof_line in component_table, f'Observed or official component token drift: {name}')
    comparisons.append((name, same))


for key, official_key in [('joint', 'Space25'), ('half', 'Space50'), ('one', 'Space100'), ('oneAndHalf', 'Space150'), ('two', 'Space200'), ('three', 'Space300'), ('four', 'Space400')]:
    compare('space' + key.capitalize(), space[key], measurement(official_key))
for key, official_key in [('inner', 'ExtraSmall'), ('outer', 'Large'), ('medium', 'Medium'), ('card', 'Medium'), ('dialog', 'ExtraLarge')]:
    compare('shape' + key.capitalize(), shape_values[key], shape(official_key))
for key, official_key in [('leadingSlot', 'ItemLeadingIconExpressiveSize'), ('trailingSlot', 'ItemTrailingIconExpressiveSize'), ('listGutter', 'ItemLeadingSpace'), ('desktopTwoLineRow', 'ItemTwoLineContainerHeight'), ('compactTwoLineRow', 'ItemTwoLineContainerHeight')]:
    compare('list' + key.capitalize(), layout[key], list_value(official_key))
compare('listHorizontalgap', space['oneAndHalf'], list_value('ItemBetweenSpace'))
for key, official_key in [('inner', 'ItemContainerExpressiveShape'), ('outer', 'ItemSelectedContainerExpressiveShape'), ('medium', 'ItemHoveredContainerExpressiveShape')]:
    compare('listState' + key.capitalize(), shape_values[key], list_value(official_key))
compare('smallAppbarHeight', layout['mobileAppBar'], resolve(upstream('AppBarSmallTokens.kt', 'ContainerHeight')))
compare('touchMintarget', layout['minAction'], 48)
compare('connectedSeam', space['joint'], resolve(upstream('ConnectedButtonGroupSmallTokens.kt', 'BetweenSpace')))
compare('connectedInner', shape_values['inner'], shape('Small'))
# Distinct measurements: reference vertical group hitbox vs stock small visual container.
# Retain the numeric difference but never equate their semantics.
compare('connectedHeight', layout['workToolDesktopTarget'], resolve(upstream('ConnectedButtonGroupSmallTokens.kt', 'ContainerHeight')))
compare('cardOuter', shape_values['card'], 12)
compare('cardPadding', space['two'], 16)
for prop, name, key in [('hover-layer','stateHover','HoverOpacity'), ('press-layer','statePress','PressedOpacity')]:
    compare(name, observed['stateOpacityPercent'][prop], 100*number(upstream('StateLayerTokens.kt',key)))
# Non-numeric difference: custom fixed 24px outer corners are not stock full radius.
require(shape_values['toolOuter'] == 24, 'Review owner-shaped connected outer corner')
require(upstream('ConnectedButtonGroupSmallTokens.kt','ContainerShape').endswith('CornerFull'), 'Review official connected outer variant')
print(f'Component observations: {len(comparisons)+1} declarations checked, {sum(same for _, same in comparisons)} numeric matches; non-stock or incomparable differences are preserved in proof source and README.')
print('Numeric divergences:', ', '.join(name for name, same in comparisons if not same))

"""Generates DATA_MODEL.md (Mermaid ERD + table catalogue) from prisma/schema.prisma.
Run: python3 scripts/gen-data-model.py   (keep the doc in sync after schema changes)."""
import re
src = open('prisma/schema.prisma', encoding='utf-8').read()
models = dict(re.findall(r'^model (\w+) \{\n(.*?)^\}', src, re.S | re.M))
enums = set(re.findall(r'^enum (\w+)', src, re.M))
maps = {m: (re.search(r'@@map\("(\w+)"\)', b) or [None, m])[1] for m, b in models.items()}
rels, attrs = [], {}
for m, body in models.items():
    attrs[m] = []
    for line in body.splitlines():
        line = line.strip()
        if not line or line.startswith('//') or line.startswith('@@'):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        name, typ = parts[0], parts[1]
        base = typ.rstrip('?[]')
        if base in models:
            if '@relation(' in line and 'fields:' in line and not typ.endswith('[]'):
                opt = typ.endswith('?')
                label = name
                rels.append(f'    {maps[m].upper()} }}o--{"o|" if opt else "||"} {maps[base].upper()} : "{label}"')
            continue
        key = 'PK' if '@id' in line else ('FK' if name.endswith('Id') else ('UK' if '@unique' in line else ''))
        t = {'Decimal': 'numeric', 'DateTime': 'timestamptz' if '@db.Date' not in line else 'date', 'String': 'text', 'Int': 'int', 'BigInt': 'bigint', 'Boolean': 'bool', 'Json': 'jsonb'}.get(base, 'enum' if base in enums else base)
        if '@db.Uuid' in line: t = 'uuid'
        if '@db.Decimal(18, 4)' in line: t = 'money18_4'
        if '@db.Decimal(18, 6)' in line: t = 'rate18_6'
        attrs[m].append((t, name, key))
core = ['Order', 'Container', 'Customer', 'Supplier', 'Payment', 'OrderCostEntry', 'ContainerAllocation', 'JournalEntry', 'JournalLine', 'Account', 'CashAccount']
out = ['# DATA_MODEL.md — Cars LY (كارز LY)', '',
       'PostgreSQL 16 via Prisma. Generated from `prisma/schema.prisma` by `scripts/gen-data-model.py`; do not edit by hand.', '',
       '## Conventions', '',
       '- Primary keys are UUID v7 (time-ordered) unless noted; `audit_logs` uses a bigint sequence.',
       '- Money is `NUMERIC(18,4)` (shown as `money18_4`), exchange rates `NUMERIC(18,6)` (`rate18_6`). No floats.',
       '- Business dates are PostgreSQL `date`; event times are `timestamptz` stored in UTC and shown in Africa/Tripoli.',
       '- Editable tables carry `version` (optimistic locking), `createdAt/updatedAt/createdById/updatedById` and soft delete (`deletedAt/deletedById/deleteReason`).',
       '- Journal-line dimensions (customerId, orderId, supplierId, employeeId, cashAccountId, containerId) are indexed reference columns used for sub-ledgers and statements.',
       '- Integrity enforced in the database (migration `*_integrity`): balanced-entry constraint trigger, immutable journal and audit log, partial unique indexes on active VIN and on (auction, lot), CHECK constraints on amounts and rates.', '',
       '## Entity-relationship diagram (all relations)', '', '```mermaid', 'erDiagram'] + sorted(set(rels))
for m in core:
    out.append(f'    {maps[m].upper()} {{')
    for t, n, k in attrs[m]:
        out.append(f'        {t} {n}{" " + k if k else ""}')
    out.append('    }')
out += ['```', '', f'## Table catalogue ({len(models)} tables)', '', '| Prisma model | Table | Columns |', '|---|---|---|']
for m in models:
    cols = ', '.join(f'`{n}`' for _, n, _ in attrs[m])
    out.append(f'| {m} | `{maps[m]}` | {cols} |')
open('DATA_MODEL.md', 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print(len(models), 'models,', len(set(rels)), 'relations')

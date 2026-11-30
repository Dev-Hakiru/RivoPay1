// Temporary probe: discover which Supavisor region hosts the project.
import { Client } from 'pg'

const REF = 'gbajsnsvthyyxdenubtn'
const regions = [
  'us-east-1', 'us-east-2', 'us-west-1', 'us-west-2', 'ca-central-1', 'sa-east-1',
  'eu-west-1', 'eu-west-2', 'eu-west-3', 'eu-central-1', 'eu-central-2', 'eu-north-1',
  'eu-south-1', 'eu-south-2', 'af-south-1', 'il-central-1', 'me-south-1', 'me-central-1',
  'ap-south-1', 'ap-south-2', 'ap-southeast-1', 'ap-southeast-2', 'ap-southeast-3', 'ap-southeast-4',
  'ap-northeast-1', 'ap-northeast-2', 'ap-east-1',
]

async function probe(region: string) {
  const c = new Client({
    host: `aws-0-${region}.pooler.supabase.com`,
    port: 5432,
    user: `postgres.${REF}`,
    password: 'x-probe-invalid',
    database: 'postgres',
    connectionTimeoutMillis: 6000,
    ssl: { rejectUnauthorized: false },
  })
  c.on('error', () => {})
  try {
    await c.connect()
    await c.end()
    return { region, ok: true, msg: 'CONNECTED (unexpected)' }
  } catch (e: any) {
    try { await c.end() } catch {}
    const code = e?.code ? `[${e.code}] ` : ''
    return { region, ok: false, msg: code + String(e?.message ?? e).slice(0, 110) }
  }
}

const results = await Promise.all(regions.map(probe))
for (const r of results) console.log(`${r.region.padEnd(15)} ${r.msg}`)

import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import { SUPPLY_CATEGORIES } from '../db/seed.js';
import type { AgentContext, AgentResult } from './types.js';

export interface DemandForecastRow {
  category: string;
  itemName: string;
  unit: string;
  submittedDemandQty: number;
  aiEstimatedDemandQty: number;
  totalProjectedRequirement: number;
  availableStockQty: number;
  reservedStockQty: number;
  supplyDeficit: number;
  coveragePct: number;
  priorityScore: number;
  explanation: string;
}

export function computeDemandForecast(): DemandForecastRow[] {
  const db = getDb();

  const regions = db
    .prepare(`SELECT id, name, severity, population_affected, underserved_flag FROM affected_regions`)
    .all() as Array<{
    id: string;
    name: string;
    severity: string;
    population_affected: number;
    underserved_flag: number;
  }>;

  const submittedRows = db
    .prepare(`
      SELECT ri.category, SUM(MAX(0, ri.requested_qty - ri.fulfilled_qty)) AS open_requested
      FROM relief_request_items ri
      JOIN relief_requests rr ON rr.id = ri.request_id
      WHERE rr.status != 'cancelled'
      GROUP BY ri.category
    `)
    .all() as Array<{ category: string; open_requested: number }>;

  const submittedMap = new Map(submittedRows.map((r) => [r.category, r.open_requested]));

  const stockRows = db
    .prepare(`
      SELECT category, SUM(available_qty) AS avail, SUM(reserved_qty) AS resv
      FROM inventory
      GROUP BY category
    `)
    .all() as Array<{ category: string; avail: number; resv: number }>;

  const stockMap = new Map(stockRows.map((r) => [r.category, { avail: r.avail, resv: r.resv }]));

  const severityMultiplier: Record<string, number> = {
    critical: 1.35,
    high: 1.15,
    moderate: 0.9,
    low: 0.65,
  };

  return SUPPLY_CATEGORIES.map((cat) => {
    // AI-estimated 72h population need separate from submitted requests
    const aiEstimated = Math.round(
      regions.reduce((sum, reg) => {
        const mult = severityMultiplier[reg.severity] ?? 1.0;
        return sum + (reg.population_affected / 100) * cat.basePer100People * mult * 0.25;
      }, 0)
    );

    const submitted = submittedMap.get(cat.category) ?? 0;
    // Total projected requirement blends actual submitted unfulfilled requests + uncaptured AI-estimated buffer
    const totalProjected = Math.max(submitted, Math.round(submitted * 0.4 + aiEstimated * 0.8));
    const stock = stockMap.get(cat.category) ?? { avail: 0, resv: 0 };
    const deficit = Math.max(0, totalProjected - stock.avail);
    const coveragePct = totalProjected > 0 ? Math.min(100, Math.round((stock.avail / totalProjected) * 100)) : 100;

    const criticalityWeight = ['drinking_water', 'essential_medicines', 'first_aid_kits', 'food_packets'].includes(
      cat.category
    )
      ? 18
      : 8;
    const priorityScore = Number(
      Math.min(100, (deficit > 0 ? 45 + (100 - coveragePct) * 0.4 : 20) + criticalityWeight).toFixed(1)
    );

    const explanation =
      deficit > 0
        ? `Deficit of ${deficit.toLocaleString()} ${cat.unit}: ${submitted.toLocaleString()} submitted + ${aiEstimated.toLocaleString()} AI-estimated population need exceeds ${stock.avail.toLocaleString()} available stock.`
        : `Stock sufficient (${coveragePct}% coverage): ${stock.avail.toLocaleString()} available vs ${totalProjected.toLocaleString()} projected requirement.`;

    return {
      category: cat.category,
      itemName: cat.itemName,
      unit: cat.unit,
      submittedDemandQty: submitted,
      aiEstimatedDemandQty: aiEstimated,
      totalProjectedRequirement: totalProjected,
      availableStockQty: stock.avail,
      reservedStockQty: stock.resv,
      supplyDeficit: deficit,
      coveragePct,
      priorityScore,
      explanation,
    };
  }).sort((a, b) => b.priorityScore - a.priorityScore);
}

export function runNeedSignal(ctx: AgentContext): AgentResult {
  const db = getDb();
  const taskId = uuidv4();
  const forecast = computeDemandForecast();
  const deficits = forecast.filter((f) => f.supplyDeficit > 0);
  const underserved = db
    .prepare(`SELECT zone_code, name, population_affected FROM affected_regions WHERE underserved_flag = 1`)
    .all() as Array<{ zone_code: string; name: string; population_affected: number }>;

  const topGap = deficits[0];
  const reasoningSummary = topGap
    ? `NeedSignal detected ${deficits.length} category shortfalls. Most urgent gap: ${topGap.itemName} (deficit ${topGap.supplyDeficit} ${topGap.unit}, ${topGap.coveragePct}% coverage). ${underserved.length} underserved zones flagged.`
    : `NeedSignal evaluated all 10 supply categories; aggregate warehouse stocks currently cover projected demand.`;

  return {
    agentId: 'need_signal',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: ['relief_requests', 'affected_regions', 'inventory'],
    output: {
      forecast,
      deficitCount: deficits.length,
      mostUrgentCategory: topGap ?? null,
      underservedRegions: underserved,
      distinctionNote: 'Submitted relief requests and AI-estimated population requirements are tracked separately.',
    },
    reasoningSummary,
    confidence: 0.89,
    status: 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: false,
  };
}

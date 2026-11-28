export type Expense = {
  id: string;
  label: string;
  kind: "item" | "tax" | "delivery" | "add_on" | "fee" | "discount" | "rounding";
  amountMinor: number;
  removable: boolean;
  evidenceIds: string[];
};

export type SceneView = "stack" | "treemap";

export type CheckoutSceneProps = {
  expenses: readonly Expense[];
  selectedId: string | null;
  removeIds: readonly string[];
  view: SceneView;
  canEdit: boolean;
  onSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onViewSettled: (view: SceneView) => void;
};

export type Scenario = "match" | "mismatch";

export const expenses: readonly Expense[] = [
  { id: "item-headphones", label: "Headphones", kind: "item", amountMinor: 10000, removable: false, evidenceIds: ["observe-item"] },
  { id: "tax", label: "Tax", kind: "tax", amountMinor: 2000, removable: false, evidenceIds: ["observe-tax"] },
  { id: "delivery", label: "Delivery", kind: "delivery", amountMinor: 800, removable: false, evidenceIds: ["observe-delivery"] },
  { id: "cover", label: "Protection cover", kind: "add_on", amountMinor: 1200, removable: true, evidenceIds: ["observe-cover"] },
];

export const currency = "GBP";
export const baselineTotal = expenses.reduce((sum, line) => sum + line.amountMinor, 0);
export const formatMoney = new Intl.NumberFormat("en-GB", { style: "currency", currency });
export const money = (minor: number) => formatMoney.format(minor / 100);

export type ReplayOperation = {
  operationId: string;
  startedAt: number;
  observedAt: number;
  removeIds: string[];
};

export function replayKey(scenario: Scenario) {
  return `hidn.replay.${scenario}`;
}

export function readOperation(scenario: Scenario): ReplayOperation | null {
  try {
    const saved = sessionStorage.getItem(replayKey(scenario));
    const candidate = saved && JSON.parse(saved);
    if (
      candidate && typeof candidate.operationId === "string" &&
      Number.isFinite(candidate.startedAt) && Number.isFinite(candidate.observedAt) &&
      Array.isArray(candidate.removeIds) &&
      candidate.removeIds.length === 1 && candidate.removeIds[0] === "cover"
    ) return candidate;
  } catch {
    // The replay still works in browsers that disallow session storage.
  }
  return null;
}

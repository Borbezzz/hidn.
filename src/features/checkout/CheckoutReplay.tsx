"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckoutScenePreview } from "./CheckoutScenePreview";
import { baselineTotal, expenses, money, readOperation, replayKey } from "./replay";
import type { ReplayOperation, Scenario } from "./replay";
import styles from "./checkout.module.css";

const observeDelay = 1100;
const applyDelay = 1250;
const verifyDelay = 2700;
const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC" });

export function CheckoutReplay({ scenario }: { scenario: Scenario }) {
  const [observationStarted, setObservationStarted] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const [operation, setOperation] = useState<ReplayOperation | null>(null);
  const [removeIds, setRemoveIds] = useState<string[]>([]);
  const [selectedId, setSelectedId] = useState("cover");
  const [review, setReview] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [settledView, setSettledView] = useState<"stack" | "treemap">("stack");
  const rows = useRef<Record<string, HTMLButtonElement | null>>({});
  const reviewTitle = useRef<HTMLHeadingElement>(null);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  const applyGuard = useRef(false);

  useEffect(() => {
    const saved = readOperation(scenario);
    const started = Date.now();
    setObservationStarted(saved?.observedAt ? saved.observedAt - observeDelay : started);
    setNow(started);
    if (saved) {
      applyGuard.current = true;
      setOperation(saved);
      setRemoveIds(saved.removeIds);
      setReview(true);
    }
  }, [scenario]);

  const observedAt = observationStarted === null ? null : observationStarted + observeDelay;
  const observing = observedAt === null || now < observedAt;
  const elapsed = operation ? now - operation.startedAt : 0;
  const pending = Boolean(operation && elapsed < verifyDelay);
  const verifying = pending && elapsed >= applyDelay;
  const finished = Boolean(operation && !pending);
  const mismatch = finished && scenario === "mismatch";
  const view = review ? "treemap" : "stack";

  useEffect(() => {
    if (observedAt === null) return;
    const deadline = operation
      ? operation.startedAt + (elapsed < applyDelay ? applyDelay : verifyDelay)
      : observedAt;
    if ((!operation && !observing) || finished) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [elapsed, finished, observedAt, observing, operation]);

  useEffect(() => {
    if (finished) resultTitle.current?.focus();
  }, [finished]);

  const onViewSettled = useCallback((next: "stack" | "treemap") => setSettledView(next), []);
  const removed = expenses.filter((line) => removeIds.includes(line.id));
  const projected = baselineTotal - removed.reduce((sum, line) => sum + line.amountMinor, 0);
  const observedTotal = mismatch ? projected + 500 : projected;
  const sceneExpenses = mismatch
    ? expenses.map((line) => line.kind === "delivery" ? { ...line, amountMinor: 1300 } : line)
    : expenses;
  const selected = expenses.find((line) => line.id === selectedId) ?? expenses[0];
  const capturedAt = finished && operation ? operation.startedAt + verifyDelay : observedAt;
  const canEdit = !observing && !review && !operation && settledView === view;

  function select(id: string) {
    setSelectedId(id);
  }

  function remove(id: string) {
    if (!canEdit || !expenses.some((line) => line.id === id && line.removable && line.amountMinor > 0)) return;
    setRemoveIds((current) => current.includes(id) ? current : [...current, id]);
    setSelectedId(id);
  }

  function undo(id: string) {
    setRemoveIds((current) => current.filter((removedId) => removedId !== id));
    setSelectedId(id);
    rows.current[id]?.focus();
  }

  function openReview() {
    setReview(true);
    requestAnimationFrame(() => reviewTitle.current?.focus());
  }

  function backToLayers() {
    setReview(false);
    requestAnimationFrame(() => rows.current[selectedId]?.focus());
  }

  function apply() {
    if (!review || settledView !== view || !removeIds.length || observedAt === null || applyGuard.current) return;
    applyGuard.current = true;
    const startedAt = Date.now();
    const next = { operationId: crypto.randomUUID(), startedAt, observedAt, removeIds: [...removeIds] };
    try {
      sessionStorage.setItem(replayKey(scenario), JSON.stringify(next));
    } catch {
      // The current tab can finish the replay without persistence.
    }
    setNow(startedAt);
    setOperation(next);
  }

  const stageText = observing ? "Reading the order summary"
    : verifying ? "Reading the updated checkout"
    : pending ? "Applying your approved change"
    : finished ? "Fresh checkout read complete"
    : "Order summary read";

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <a className={styles.wordmark} href="/">hidn<span>.</span></a>
        <span className={styles.headerDivider} />
        <span className={styles.merchant}>Demo Shop</span>
        <span className={styles.source}><i aria-hidden="true" /> Demo replay</span>
      </header>
      <div className={styles.workspace}>
        <section className={styles.stage} aria-label="Checkout visualization">
          <div className={styles.stageHeader}>
            <h1>{finished ? "Observed breakdown" : review ? "Checkout breakdown" : "Checkout layers"}</h1>
            {!observing && <span>{expenses.length - removeIds.length} expenses</span>}
          </div>
          {observing ? (
            <div className={styles.loading}><span aria-hidden="true" /><p>Reading the order summary…</p></div>
          ) : (
            <CheckoutScenePreview
              expenses={sceneExpenses} selectedId={selectedId} removeIds={removeIds} view={view} canEdit={canEdit}
              onSelect={select} onRemove={remove} onViewSettled={onViewSettled}
            />
          )}
          <div className={styles.activity}>
            <span className={styles.activityDot} data-active={observing || pending} aria-hidden="true" />
            <div>
              <strong>Agent activity</strong>
              <p role="status">{stageText}</p>
              <details>
                <summary>View milestones</summary>
                <ol>
                  <li>Cart opened</li>
                  {!observing && <li>Order summary read</li>}
                  {operation && <li>Approved change started</li>}
                  {operation && elapsed >= applyDelay && <><li>Protection cover removed</li><li>Fresh checkout read started</li></>}
                  {finished && <li>Fresh checkout read complete</li>}
                </ol>
              </details>
            </div>
          </div>
        </section>

        <aside className={styles.inspector} aria-label="Checkout review">
          {observing ? (
            <div className={styles.reading}><h2>Order summary</h2><p>Waiting for the checkout read.</p></div>
          ) : (
            <>
              <div className={styles.summary}>
                <p className={styles.caption}>{finished ? "Observed total" : "Current total"}</p>
                <p className={styles.total}>{money(finished ? observedTotal : baselineTotal)}</p>
                <div className={styles.totals}>
                  {finished && <div><span>Original total</span><strong>{money(baselineTotal)}</strong></div>}
                  <div><span>Projected total</span><strong>{money(projected)}</strong></div>
                  {mismatch && <div><span>Difference</span><strong>+{money(observedTotal - projected)}</strong></div>}
                  {!finished && removed.length > 0 && <div><span>Projected savings</span><strong className={styles.gold}>{money(baselineTotal - projected)}</strong></div>}
                  {finished && !mismatch && <div><span>Verified savings</span><strong className={styles.verified}>{money(baselineTotal - observedTotal)}</strong></div>}
                </div>
                <span className={styles.srOnly} role="status">Projected total {money(projected)}</span>
              </div>

              {finished && (
                <section className={styles.result} data-mismatch={mismatch}>
                  <h2 tabIndex={-1} ref={resultTitle}>{mismatch ? "Couldn’t verify this price" : "Price verified"}</h2>
                  <p>{mismatch ? "Protection cover was removed. Delivery increased from £8.00 to £13.00." : "The fresh checkout read matches your projection."}</p>
                  <details>
                    <summary>View fresh checkout evidence</summary>
                    <p>Demo Shop order summary · {capturedAt && time.format(capturedAt)} UTC</p>
                    <p>Headphones £100.00 · Tax £20.00 · Delivery {money(mismatch ? 1300 : 800)} · Total {money(observedTotal)}</p>
                  </details>
                </section>
              )}

              {review && !finished && (
                <section className={styles.review}>
                  <h2 ref={reviewTitle} tabIndex={-1}>{pending ? "Updating checkout" : "Review changes"}</h2>
                  {removed.map((line) => (
                    <p key={line.id}>Remove {line.label.toLowerCase()} <strong>−{money(line.amountMinor)}</strong></p>
                  ))}
                </section>
              )}

              <div className={styles.expenses}>
                <h2>Expenses</h2>
                <ul>
                  {expenses.map((line) => {
                    const removedFromPlan = removeIds.includes(line.id);
                    const amount = mismatch && line.kind === "delivery" ? 1300 : line.amountMinor;
                    return (
                      <li key={line.id} data-selected={selected.id === line.id}>
                        <button
                          type="button" className={styles.expense}
                          ref={(element) => { rows.current[line.id] = element; }}
                          aria-pressed={selected.id === line.id}
                          onClick={() => select(line.id)}
                        >
                          <span className={styles.swatch} data-kind={line.kind} aria-hidden="true" />
                          <span>
                            <strong>{line.label}</strong>
                            <small>{removedFromPlan ? (finished ? "Removed" : "Removed from plan") : line.removable ? "Optional" : "Required"}</small>
                          </span>
                          <strong className={styles.amount} data-removed={removedFromPlan}>{money(amount)}</strong>
                        </button>
                        {canEdit && line.removable && selected.id === line.id && (
                          <div className={styles.lineAction}>
                            {removedFromPlan
                              ? <button type="button" onClick={() => undo(line.id)}>Undo</button>
                              : <button type="button" onClick={() => remove(line.id)}>Remove from plan</button>}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className={styles.evidence}>
                <button type="button" className={styles.evidenceToggle} aria-expanded={evidenceOpen}
                  aria-controls="expense-evidence" onClick={() => setEvidenceOpen(!evidenceOpen)}>
                  View evidence <span aria-hidden="true">{evidenceOpen ? "−" : "+"}</span>
                </button>
                <div id="expense-evidence" hidden={!evidenceOpen}>
                  <strong>{selected.label}</strong>
                  <p>
                    {selected.id === "cover"
                      ? finished ? "Protection cover is absent from the refreshed order summary." : "Protection cover £12.00 · Optional cover selected in checkout."
                      : `${selected.label} ${money(mismatch && selected.id === "delivery" ? 1300 : selected.amountMinor)} · Required expense.`}
                  </p>
                  {capturedAt !== null && <p>Demo Shop · {time.format(capturedAt)} UTC</p>}
                </div>
              </div>

              <div className={styles.actions}>
                {!finished && !review && <p className={styles.actionTotal} aria-hidden="true"><span>{removed.length ? "Projected" : "Current"}</span><strong>{money(projected)}</strong></p>}
                {finished ? <a className={styles.secondary} href="/">Start another replay</a>
                  : pending ? <button className={styles.primary} disabled>{verifying ? "Verifying updated total…" : "Applying to checkout…"}</button>
                  : review ? <>
                    <button className={styles.secondary} onClick={backToLayers}>Back to layers</button>
                    <button className={styles.primary} disabled={settledView !== view} onClick={apply}>Apply to checkout</button>
                  </> : <button className={styles.primary} disabled={!removed.length} onClick={openReview}>Review changes <span aria-hidden="true">→</span></button>}
              </div>
            </>
          )}
        </aside>
      </div>
    </main>
  );
}

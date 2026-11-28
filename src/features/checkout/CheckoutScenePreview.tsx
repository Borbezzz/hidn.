"use client";

import { useEffect, useRef, useState } from "react";
import type { CSSProperties, PointerEvent } from "react";
import { expenses, money } from "./replay";
import type { CheckoutSceneProps } from "./replay";
import styles from "./checkout.module.css";

type Drag = { id: string; pointerId: number; x: number; y: number; active: boolean };

export function CheckoutScenePreview({
  expenses, selectedId, removeIds, view, canEdit, onSelect, onRemove, onViewSettled,
}: CheckoutSceneProps) {
  const drag = useRef<Drag | null>(null);
  const tray = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState<{ id: string; x: number; y: number; over: boolean } | null>(null);

  useEffect(() => {
    onViewSettled(view);
  }, [view, onViewSettled]);

  useEffect(() => {
    function cancel(event: KeyboardEvent) {
      if (event.key === "Escape" && drag.current) {
        drag.current = null;
        setOffset(null);
      }
    }
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  }, []);

  function insideTray(x: number, y: number) {
    const bounds = tray.current?.getBoundingClientRect();
    return !!bounds && x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom;
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const x = event.clientX - current.x;
    const y = event.clientY - current.y;
    if (!current.active && Math.hypot(x, y) < 8) return;
    current.active = true;
    setOffset({ id: current.id, x, y, over: insideTray(event.clientX, event.clientY) });
  }

  function finish(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    drag.current = null;
    setOffset(null);
    if (current.active && insideTray(event.clientX, event.clientY)) onRemove(current.id);
  }

  const visible = expenses.filter((line) => !removeIds.includes(line.id));
  const positive = visible.filter((line) => line.amountMinor > 0);
  const [first, ...rest] = positive;

  function tile(line: (typeof positive)[number]) {
    return (
      <button
        key={line.id} type="button" tabIndex={-1}
        className={styles.tile} data-kind={line.kind} data-selected={selectedId === line.id}
        onClick={() => onSelect(line.id)}
        style={{ flexGrow: line.amountMinor }}
      >
        <span>{line.label}</span><strong>{money(line.amountMinor)}</strong>
      </button>
    );
  }

  return (
    <div className={styles.sceneBody}>
      {view === "treemap" ? (
        <div className={styles.square} aria-label="Projected checkout breakdown">
          {first ? <>
            {tile(first)}
            {rest.length > 0 && <div className={styles.tileColumn} style={{ flexGrow: rest.reduce((n, line) => n + line.amountMinor, 0) }}>
              {rest.map(tile)}
            </div>}
          </> : <p>No positive-priced expenses</p>}
        </div>
      ) : (
        <div className={styles.stack} aria-label="Checkout layers">
          <div className={styles.plinth} />
          {visible.map((line, index) => (
            <button
              key={line.id} type="button" tabIndex={-1}
              className={styles.slab} data-kind={line.kind}
              data-selected={selectedId === line.id} data-dragging={offset?.id === line.id}
              data-removable={canEdit && line.removable}
              style={{
                "--layer": index,
                "--drag-x": `${offset?.id === line.id ? offset.x : 0}px`,
                "--drag-y": `${offset?.id === line.id ? offset.y : 0}px`,
              } as CSSProperties}
              onClick={() => onSelect(line.id)}
              onPointerDown={(event) => {
                if (!event.isPrimary || event.button !== 0) return;
                onSelect(line.id);
                if (!canEdit || !line.removable) return;
                drag.current = { id: line.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, active: false };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={move}
              onPointerUp={finish}
              onLostPointerCapture={() => {
                drag.current = null;
                setOffset(null);
              }}
            >
              <span className={styles.slabShape}><i /><i /><i /></span>
              <span className={styles.slabLabel}>{line.label} <strong>{money(line.amountMinor)}</strong></span>
            </button>
          ))}
        </div>
      )}
      {canEdit && view === "stack" && (
        <div ref={tray} className={styles.tray} data-over={offset?.over ?? false}>
          <span aria-hidden="true">↓</span> Drop an optional layer here
        </div>
      )}
    </div>
  );
}

const noop = () => {};

export function LandingStack() {
  return (
    <div className={styles.landingStack} aria-hidden="true" inert>
      <CheckoutScenePreview
        expenses={expenses} selectedId="cover" removeIds={[]} view="stack" canEdit={false}
        onSelect={noop} onRemove={noop} onViewSettled={noop}
      />
    </div>
  );
}

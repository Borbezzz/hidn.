"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { LandingStack } from "./CheckoutScenePreview";
import { replayKey } from "./replay";
import type { Scenario } from "./replay";
import styles from "./checkout.module.css";

function resetReplay(scenario: Scenario) {
  try {
    sessionStorage.removeItem(replayKey(scenario));
  } catch {
    // An in-memory replay is still available.
  }
}

export function Landing() {
  const [unsupported, setUnsupported] = useState(false);

  function checkLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setUnsupported(true);
  }

  return (
    <main className={styles.shell}>
      <header className={styles.header}>
        <a className={styles.wordmark} href="/">hidn<span>.</span></a>
      </header>
      <div className={styles.landing}>
        <section className={styles.hero}>
          <h1>Every price<br />has layers.</h1>
          <p>See what makes up your checkout total and decide which optional extras to keep.</p>
          <form className={styles.linkForm} onSubmit={checkLink}>
            <label htmlFor="checkout-url">Paste a checkout link</label>
            <div className={styles.formRow}>
              <input id="checkout-url" name="checkoutUrl" type="url" placeholder="https://shop.example/checkout" required
                onChange={() => setUnsupported(false)} />
              <button className={styles.secondary} type="submit">Inspect</button>
            </div>
            {unsupported && <p role="alert" className={styles.error}>This checkout link is unsupported in the preview. Try the demo below.</p>}
          </form>
          <div className={styles.demoLinks}>
            <a className={styles.primary} href="/checkout" onClick={() => resetReplay("match")}>Try the demo <span aria-hidden="true">↗</span></a>
            <a className={styles.textLink} href="/checkout?scenario=mismatch" onClick={() => resetReplay("mismatch")}>Try a price mismatch</a>
          </div>
        </section>
        <LandingStack />
      </div>
    </main>
  );
}

import { Component } from '@angular/core';

/** SharnX Sync wordmark. The two bars stand for two people's text cursors. */
@Component({
  selector: 'app-brand-logo',
  template: `
    <svg viewBox="0 0 20 24" width="20" height="24" aria-hidden="true">
      <rect class="cursor-one" x="3" y="1" width="4" height="17" rx="1" />
      <rect class="cursor-two" x="12" y="6" width="4" height="17" rx="1" />
    </svg>
    <span>SharnX <span class="product">Sync</span></span>
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.625rem;
      font-size: 1.0625rem;
      font-weight: 650;
    }

    .cursor-one {
      fill: var(--color-accent);
    }

    .cursor-two {
      fill: var(--color-accent-warm);
    }

    .product {
      color: var(--color-muted);
      font-weight: 450;
    }
  `,
})
export class BrandLogo {}

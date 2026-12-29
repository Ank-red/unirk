<!-- 単一 DOM レスポンシブナビゲーション（広幅時は上部水平タブ・狭幅時は下部ボトムバー） -->
<script lang="ts">
  import { unirkState } from "../states/unirkState.svelte.ts";
  import type { AppView } from "../states/unirkState.svelte.ts";

  const navItems: readonly { id: AppView; label: string; icon: string }[] = [
    { id: "dashboard", label: "ダッシュボード", icon: "dashboard" },
    { id: "items", label: "アイテム", icon: "view_list" },
    { id: "settings", label: "設定", icon: "settings" },
  ];
</script>

<nav
  class="unirk-main-nav surface-container-low"
  aria-label="メインナビゲーション"
>
  {#each navItems as item (item.id)}
    <button
      type="button"
      class={[
        "unirk-nav-btn",
        unirkState.activeView === item.id ? "active fill" : "transparent",
      ]}
      aria-current={unirkState.activeView === item.id ? "page" : undefined}
      onclick={() => unirkState.navigateTo(item.id)}
    >
      <i aria-hidden="true">{item.icon}</i>
      <span>{item.label}</span>
    </button>
  {/each}
</nav>

<style>
  .unirk-main-nav {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 0.5rem;
    box-sizing: border-box;
    inline-size: 100%;
    min-block-size: 3rem;
    padding: 0.35rem 1rem;
    border-bottom: 1px solid var(--outline-variant);
  }

  .unirk-nav-btn {
    margin: 0;
  }

  @media (max-width: 600px) {
    .unirk-main-nav {
      position: fixed;
      right: 0;
      bottom: 0;
      left: 0;
      z-index: var(--ank-z-header, 50);
      gap: 0.15rem;
      max-inline-size: 100vw;
      min-block-size: calc(4rem + env(safe-area-inset-bottom, 0px));
      padding: 0.25rem 0.25rem calc(0.25rem + env(safe-area-inset-bottom, 0px));
      overflow: hidden;
      background: var(--surface-container);
      border-top: 1px solid var(--outline-variant);
      border-bottom: none;
    }

    .unirk-nav-btn {
      flex: 1 1 0;
      flex-direction: column;
      gap: 0.15rem;
      min-inline-size: 0;
      block-size: auto;
      min-block-size: 3.1rem;
      padding: 0.25rem;
    }

    .unirk-nav-btn > span {
      max-inline-size: 100%;
      overflow: hidden;
      font-size: 0.72rem;
      line-height: 1.1;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>

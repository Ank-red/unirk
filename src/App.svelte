<!-- アプリルートシェル：タイトルバー・ヘッダー・画面切替・キーボード保護ショートカット -->
<script lang="ts">
  import { BarTitle } from "@ankred/toolkit-ui/svelte";
  import type { TitlebarAction, TitlebarBadge } from "@ankred/toolkit-ui/types";
  import { onMount } from "svelte";
  import BarHeader from "./components/BarHeader.svelte";
  import DialogItemEditor from "./components/DialogItemEditor.svelte";
  import DialogWorkModeUnlock from "./components/DialogWorkModeUnlock.svelte";
  import { unirkState } from "./states/unirkState.svelte.ts";
  import Dashboard from "./views/Dashboard.svelte";
  import Items from "./views/Items.svelte";
  import Settings from "./views/Settings.svelte";

  const titlebarBadges = $derived<readonly TitlebarBadge[]>(
    unirkState.workModeEnabled
      ? [
          {
            id: "work-mode-active",
            label: "仕事保護 ON",
            icon: "verified_user",
            tone: "primary",
          },
        ]
      : [],
  );

  const titlebarActions = $derived<readonly TitlebarAction[]>([
    {
      id: "toggle-work-mode",
      icon: unirkState.workModeEnabled ? "lock" : "lock_open",
      label: unirkState.workModeEnabled ? "仕事 ON" : "仕事 OFF",
      variant: "chip",
      tone: unirkState.workModeEnabled ? "primary" : "neutral",
      active: unirkState.workModeEnabled,
      title: "仕事モードの切り替え (Alt+W)",
      ariaLabel: unirkState.workModeEnabled
        ? "仕事モードを OFF にする (Alt+W)"
        : "仕事モードを ON にする (Alt+W)",
      onClick: () => void unirkState.requestToggleWorkMode(),
    },
    {
      id: "create-item",
      icon: "add",
      label: "追加",
      variant: "chip",
      tone: "secondary",
      title: "新しいアイテムを追加",
      ariaLabel: "新しいアイテムを追加",
      onClick: () =>
        unirkState.openCreateDialog(
          unirkState.selectedKind === "all" ? "todo" : unirkState.selectedKind,
        ),
    },
  ]);

  onMount(() => {
    void unirkState.init();

    const handleStorage = (event: StorageEvent): void => {
      unirkState.handleStorageEvent(event);
    };
    const handleDateCheck = (): void => {
      if (document.visibilityState !== "hidden") {
        unirkState.refreshTodayIso();
      }
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", handleDateCheck);
    document.addEventListener("visibilitychange", handleDateCheck);
    const dateIntervalId = setInterval(() => {
      unirkState.refreshTodayIso();
    }, 60_000);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", handleDateCheck);
      document.removeEventListener("visibilitychange", handleDateCheck);
      clearInterval(dateIntervalId);
    };
  });

  function isEditableElement(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) {
      return false;
    }
    const tag = target.tagName;
    return (
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      tag === "SELECT" ||
      target.isContentEditable
    );
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    // 長押しキーリピートによる ON/OFF 高速点滅露出を防止する
    if (event.repeat) {
      return;
    }
    if (
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (event.code === "KeyW" || event.key.toLowerCase() === "w")
    ) {
      // 仕事モード ON（緊急秘匿）は入力中でも即座に発動する一方、
      // 仕事モード OFF（解除）はフォーム入力中の誤発火を抑止し、保護設定に従う
      if (unirkState.workModeEnabled && isEditableElement(event.target)) {
        return;
      }
      event.preventDefault();
      void unirkState.requestToggleWorkMode();
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<BarTitle
  title={__APP_TITLE__}
  version={__APP_VERSION__}
  icon={unirkState.workModeEnabled ? "shield_lock" : "layers"}
  titleAlign="left"
  visibility="always"
  position="sticky"
  badges={titlebarBadges}
  actions={titlebarActions}
  showThemeToggle={true}
  themeMode={unirkState.settings.themeMode}
  onToggleTheme={() => void unirkState.cycleThemeMode()}
  syncBeerCssTop={true}
/>

<BarHeader />

<main class="responsive">
  {#if unirkState.errorMessage}
    <article class="error-container" role="alert">
      <nav class="wrap">
        <i aria-hidden="true">error</i>
        <span class="max unirk-minw0">{unirkState.errorMessage}</span>
        <button
          type="button"
          class="transparent circle"
          aria-label="エラーを閉じる"
          onclick={() => unirkState.clearError()}
        >
          <i aria-hidden="true">close</i>
        </button>
      </nav>
    </article>
  {/if}

  {#if unirkState.statusMessage}
    <article class="secondary-container" role="status">
      <nav class="wrap">
        <i aria-hidden="true">info</i>
        <span class="max unirk-minw0">{unirkState.statusMessage}</span>
      </nav>
    </article>
  {/if}

  {#if unirkState.loading && !unirkState.initialized}
    <article class="border center-align padding">
      <progress class="circle"></progress>
      <p class="small-text">ローカルデータを読み込んでいます...</p>
    </article>
  {:else if unirkState.activeView === "dashboard"}
    <Dashboard />
  {:else if unirkState.activeView === "items"}
    <Items />
  {:else}
    <Settings />
  {/if}

  <div class="large-space s"></div>
</main>

<DialogItemEditor />
<DialogWorkModeUnlock />

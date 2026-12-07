<script lang="ts">
  import { onMount } from "svelte";
  import Header from "./components/Header.svelte";
  import ItemEditorDialog from "./components/ItemEditorDialog.svelte";
  import { unirkState } from "./states/unirkState.svelte.ts";
  import DashboardView from "./views/DashboardView.svelte";
  import ItemsView from "./views/ItemsView.svelte";
  import SettingsView from "./views/SettingsView.svelte";

  onMount(() => {
    void unirkState.init();
  });

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (
      event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      (event.code === "KeyW" || event.key.toLowerCase() === "w")
    ) {
      event.preventDefault();
      void unirkState.toggleWorkMode();
    }
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<Header />

<main class="responsive unirk-container">
  {#if unirkState.errorMessage}
    <article class="error round small-margin-bottom">
      <div class="row middle-align">
        <i>error</i>
        <span class="max">{unirkState.errorMessage}</span>
        <button
          type="button"
          class="transparent circle"
          aria-label="エラーを閉じる"
          onclick={() => unirkState.clearError()}
        >
          <i>close</i>
        </button>
      </div>
    </article>
  {/if}

  {#if unirkState.statusMessage}
    <article class="secondary-container round small-margin-bottom">
      <div class="row middle-align">
        <i>info</i>
        <span class="max">{unirkState.statusMessage}</span>
      </div>
    </article>
  {/if}

  {#if unirkState.loading && !unirkState.initialized}
    <article class="border round center-align padding">
      <progress class="circle"></progress>
      <p class="small-text">ローカルデータを読み込んでいます...</p>
    </article>
  {:else if unirkState.activeView === "dashboard"}
    <DashboardView />
  {:else if unirkState.activeView === "items"}
    <ItemsView />
  {:else}
    <SettingsView />
  {/if}
</main>

<ItemEditorDialog />

<style>
  .small-margin-bottom {
    margin-bottom: 0.75rem;
  }
</style>

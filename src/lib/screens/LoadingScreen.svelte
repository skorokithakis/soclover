<script lang="ts">
  import CloverMark from "../components/CloverMark.svelte";
  import PageFrame from "../components/PageFrame.svelte";
</script>

<PageFrame>
  <div class="loading" role="status">
    <CloverMark size={36} colour="var(--colour-clover)" />
    <div>Loading…</div>
  </div>
</PageFrame>

<style>
  .loading {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: center;
    gap: var(--spacing-12);
    color: var(--colour-ink-secondary);
    font-size: 15px;
    font-weight: 600;
  }
</style>

<script lang="ts">
  interface Props {
    size?: number | string;
    colour?: string;
  }

  let { size = 20, colour = "currentColor" }: Props = $props();

  const sizeValue = $derived(typeof size === "number" ? `${size}px` : size);
</script>

<svg
  aria-hidden="true"
  style:width={sizeValue}
  style:height={sizeValue}
  viewBox="0 0 24 24"
>
  <circle cx="8" cy="8" r="5.5" fill={colour}></circle>
  <circle cx="16" cy="8" r="5.5" fill={colour}></circle>
  <circle cx="8" cy="16" r="5.5" fill={colour}></circle>
  <circle cx="16" cy="16" r="5.5" fill={colour}></circle>
</svg>

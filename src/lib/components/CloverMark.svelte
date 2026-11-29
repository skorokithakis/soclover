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
  <!-- The same clover as public/favicon.svg, scaled to keep the outer size this mark had before (2.5 to 21.5). The leaves do not cover the middle, so the last circle fills the hole. Its radius must stay above 2.6, where the leaves cross nearest the centre. -->
  <circle cx="7.45" cy="7.45" r="4.95" fill={colour}></circle>
  <circle cx="16.55" cy="7.45" r="4.95" fill={colour}></circle>
  <circle cx="7.45" cy="16.55" r="4.95" fill={colour}></circle>
  <circle cx="16.55" cy="16.55" r="4.95" fill={colour}></circle>
  <circle cx="12" cy="12" r="3.1" fill={colour}></circle>
</svg>

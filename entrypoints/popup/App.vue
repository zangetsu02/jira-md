<script lang="ts" setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import ColorModeButton from '@/components/ColorModeButton.vue'
import { jiraToMarkdown, markdownToJira } from '@/utils/converter'
import { detectDirection } from '@/utils/detect'
import { loadStoredDirection, saveDirection } from '@/utils/storage'
import type { Direction } from '@/utils/types'

interface DirectionConfig {
  label: string
  shortLabel: string
  convert: (input: string) => string
  source: string
  result: string
  placeholder: string
}

const DIRECTIONS: Record<Direction, DirectionConfig> = {
  j2m: {
    label: 'Jira → Markdown',
    shortLabel: 'Jira',
    convert: jiraToMarkdown,
    source: 'Jira wiki markup',
    result: 'Markdown',
    placeholder: 'h1. Title\n*bold* and _italic_\n* item one\n* item two',
  },
  m2j: {
    label: 'Markdown → Jira',
    shortLabel: 'MD',
    convert: markdownToJira,
    source: 'Markdown',
    result: 'Jira wiki markup',
    placeholder: '# Title\n**bold** and *italic*\n- item one\n- item two',
  },
}

const COPIED_FEEDBACK_MS = 1200
const DETECTION_BANNER_MS = 4000
const MOD_LABEL = navigator.userAgent.includes('Mac') ? '' : 'Ctrl'

const direction = ref<Direction>('j2m')
const source = ref('')
const copied = ref(false)
const lastAutoSwitch = ref<Direction | null>(null)

const config = computed(() => DIRECTIONS[direction.value])
const result = computed(() => config.value.convert(source.value))

function setDirection(next: Direction) {
  direction.value = next
}

watch(direction, next => {
  saveDirection(next)
})

function swap() {
  const previous = result.value
  direction.value = direction.value === 'j2m' ? 'm2j' : 'j2m'
  source.value = previous
}

async function copyResult() {
  if (!result.value) return
  await navigator.clipboard.writeText(result.value)
  copied.value = true
  setTimeout(() => (copied.value = false), COPIED_FEEDBACK_MS)
}

function clearAll() {
  source.value = ''
}

function handlePaste(event: ClipboardEvent) {
  const pasted = event.clipboardData?.getData('text') ?? ''
  if (!pasted) return
  const detected = detectDirection(pasted)
  if (!detected || detected === direction.value) return
  direction.value = detected
  lastAutoSwitch.value = detected
  setTimeout(() => {
    if (lastAutoSwitch.value === detected) lastAutoSwitch.value = null
  }, DETECTION_BANNER_MS)
}

function undoAutoSwitch() {
  if (!lastAutoSwitch.value) return
  direction.value = lastAutoSwitch.value === 'j2m' ? 'm2j' : 'j2m'
  lastAutoSwitch.value = null
}

function onKeydown(event: KeyboardEvent) {
  const mod = event.metaKey || event.ctrlKey
  if (!mod) return
  if (event.key === 'Enter') {
    event.preventDefault()
    copyResult()
    return
  }
  if (event.key.toLowerCase() === 'l') {
    event.preventDefault()
    swap()
  }
}

onMounted(async () => {
  const stored = await loadStoredDirection()
  if (stored) direction.value = stored
  window.addEventListener('keydown', onKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <UApp>
    <div class="w-[840px] p-3 flex flex-col gap-3">
      <header class="flex items-center justify-between">
        <div class="flex items-center gap-2">
          <UIcon name="i-lucide-arrow-left-right" class="text-primary-500 size-5" />
          <h1 class="text-sm font-semibold tracking-tight">
            Jira ↔ Markdown
          </h1>
        </div>
        <div class="flex items-center gap-1">
          <span class="text-[10px] text-neutral-400 hidden sm:inline">
            {{ MOD_LABEL }}+Enter to copy · {{ MOD_LABEL }}+L to swap
          </span>
          <ColorModeButton size="xs" />
        </div>
      </header>

      <div class="flex items-center gap-2">
        <UButtonGroup size="xs" class="grow">
          <UButton
            v-for="(cfg, key) in DIRECTIONS"
            :key
            :variant="direction === key ? 'solid' : 'soft'"
            color="primary"
            class="grow justify-center"
            @click="setDirection(key)"
          >
            {{ cfg.label }}
          </UButton>
        </UButtonGroup>
        <UButton
          icon="i-lucide-arrow-left-right"
          color="neutral"
          variant="soft"
          size="xs"
          aria-label="Swap and use result as input"
          :disabled="!result"
          @click="swap"
        />
      </div>

      <Transition
        enter-active-class="transition-all duration-150 ease-out"
        enter-from-class="opacity-0 -translate-y-1"
        leave-active-class="transition-all duration-150 ease-in"
        leave-to-class="opacity-0 -translate-y-1"
      >
        <div
          v-if="lastAutoSwitch"
          class="flex items-center justify-between rounded-md bg-primary-50 dark:bg-primary-950 border border-primary-200 dark:border-primary-900 px-3 py-1.5"
        >
          <span class="text-xs text-primary-700 dark:text-primary-200 flex items-center gap-1.5">
            <UIcon name="i-lucide-sparkles" class="size-3.5" />
            Detected {{ DIRECTIONS[lastAutoSwitch].source }} on paste — direction switched.
          </span>
          <UButton size="xs" variant="ghost" color="primary" @click="undoAutoSwitch">
            Undo
          </UButton>
        </div>
      </Transition>

      <div class="grid grid-cols-2 gap-3">
        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between h-6">
            <span class="text-xs font-medium text-neutral-500">{{ config.source }}</span>
            <UButton
              icon="i-lucide-x"
              color="neutral"
              variant="ghost"
              size="xs"
              :disabled="!source"
              aria-label="Clear input"
              @click="clearAll"
            />
          </div>
          <UTextarea
            v-model="source"
            :placeholder="config.placeholder"
            :rows="14"
            autoresize
            :maxrows="22"
            class="font-mono"
            :ui="{ base: 'text-xs leading-relaxed' }"
            @paste="handlePaste"
          />
        </div>

        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between h-6">
            <span class="text-xs font-medium text-neutral-500">{{ config.result }}</span>
            <UButton
              :icon="copied ? 'i-lucide-check' : 'i-lucide-copy'"
              :color="copied ? 'success' : 'neutral'"
              variant="ghost"
              size="xs"
              :disabled="!result"
              :label="copied ? 'Copied' : 'Copy'"
              @click="copyResult"
            />
          </div>
          <UTextarea
            :model-value="result"
            readonly
            :rows="14"
            autoresize
            :maxrows="22"
            class="font-mono"
            :ui="{ base: 'text-xs leading-relaxed' }"
          />
        </div>
      </div>

      <p class="text-[10px] text-neutral-400 text-center">
        Best-effort conversion. Exotic Jira macros are passed through unchanged.
      </p>
    </div>
  </UApp>
</template>

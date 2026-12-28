import { onUnmounted, watch, type Ref } from 'vue'

// Makes a confirmation dialog modal for keyboard and screen reader users: focus moves into it,
// everything behind it cannot be reached, Escape closes it, and focus returns to the button that
// opened it. The dialog must be teleported to <body>, outside the app root that is made inert.
export const useModalDialog = (dialog: Ref<HTMLElement | null>, isOpen: Ref<boolean>, close: () => void) => {
    let opener: HTMLElement | null = null

    const onKeydown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') close()
    }

    // iOS before 15.5 ignores `inert`; `aria-modal` on the dialog still covers VoiceOver there
    const setAppInert = (inert: boolean) => {
        document.getElementById('__nuxt')?.toggleAttribute('inert', inert)
    }

    const release = () => {
        setAppInert(false)
        document.removeEventListener('keydown', onKeydown)
    }

    watch(isOpen, (open) => {
        if (open) {
            opener = document.activeElement as HTMLElement | null
            setAppInert(true)
            document.addEventListener('keydown', onKeydown)
            dialog.value?.focus()
        } else {
            release()
            opener?.focus({ preventScroll: true })
            opener = null
        }
    }, { flush: 'post' })

    // The page can be left while the dialog is still open, and the next page must not stay inert
    onUnmounted(() => {
        if (isOpen.value) release()
    })
}

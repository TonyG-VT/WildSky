// Keep the path, test settings and fragment. Retrying must never start a fresh test player.
export function removeFreshFromAddress(): void {
    const url = new URL(window.location.href);
    if (!url.searchParams.has('fresh')) return;
    url.searchParams.delete('fresh');
    window.history.replaceState(window.history.state, '', url);
}

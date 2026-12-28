// Turns a game into what Discord calls an activity.

export function toActivity({ name, image, details, platform, since }) {
    // Discord rejects the whole activity if a text field isn't 2-128 characters.
    const text = value => (value?.trim().length >= 2 ? value.trim().slice(0, 128) : undefined);
    return {
        type: 0,
        name: text(name) ?? 'Nintendo Switch',
        details: text(details),
        state: `on ${platform}`,
        timestamps: since ? { start: since } : undefined,
        assets: image ? { large_image: image, large_text: text(name) } : undefined,
    };
}

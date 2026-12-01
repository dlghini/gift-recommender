/** The email provider refuses bursts, so reminder emails are spaced out. */
export const SEND_GAP_MS = 600;

export const pauseBetweenSends = (ms: number = SEND_GAP_MS) => new Promise<void>((done) => setTimeout(done, ms));

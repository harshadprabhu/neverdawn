/**
 * Google Cast, for phones. Chrome on Android lists TVs only for an application registered at
 * https://cast.google.com/publish (Custom Receiver, URL https://neverdawn.live/?tv). Its ID goes here; while
 * it's empty the Cast button on a phone says how to mirror the screen. Computers don't need it.
 */
export const CAST_APP: string = '';
/** what the page and the TV talk over */
export const CAST_CHANNEL = 'urn:x-cast:live.neverdawn.show';

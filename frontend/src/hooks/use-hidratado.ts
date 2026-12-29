"use client";

import { useSyncExternalStore } from "react";

const nuncaMuda = () => () => undefined;

/** `false` no HTML do servidor e até o React assumir a página; depois, `true`. */
export const useHidratado = (): boolean => useSyncExternalStore(nuncaMuda, () => true, () => false);

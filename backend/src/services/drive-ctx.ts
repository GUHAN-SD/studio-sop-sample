// Which studio's Google Drive is this piece of work for? A tiny per-request memory (AsyncLocalStorage) so storage.ts can pick
// the right studio's Drive token without every function having to pass the studio around.
import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";

interface Store { studioId?: string }
const als = new AsyncLocalStorage<Store>();

/** Express middleware: gives every request its own (initially empty) Drive scope. */
export const driveScope = (_req: Request, _res: Response, next: NextFunction) => { als.run({}, next); };
export const driveStudioId = (): string | undefined => als.getStore()?.studioId;
/** Called when a request learns which studio it belongs to (makeCtx / systemCtx / signed media link). */
export function setDriveStudio(studioId: string): void { const s = als.getStore(); if (s) s.studioId = studioId; }
/** Run background work (no HTTP request) as one studio. */
export const runDriveStudio = <T>(studioId: string, fn: () => Promise<T>): Promise<T> => als.run({ studioId }, fn);

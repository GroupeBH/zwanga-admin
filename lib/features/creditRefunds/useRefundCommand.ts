"use client";

import { useEffect, useRef, useState } from "react";
import { confirmAction } from "@/app/components/ui/Feedback";
import { useSendCreditRefundCommandMutation } from "./api";
import { confirmedResult, definitiveFailure, refundError } from "./policy";
import type {
  RefundCommand,
  RefundReview,
  SubmittedRefundCommand,
} from "./types";

/** One in-flight intent. Ambiguous replies retain the exact payload/key in memory only. */
export function useRefundCommand({
  scope,
  allows,
  onComplete,
  onBusy,
}: {
  scope: string;
  allows: (command: RefundCommand) => boolean;
  onComplete: (result: RefundReview) => void;
  onBusy?: (busy: boolean) => void;
}) {
  const [send] = useSendCreditRefundCommandMutation();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false),
    [blocked, setBlocked] = useState(false);
  const lock = useRef(false),
    mounted = useRef(true),
    halted = useRef(false);
  const pending = useRef<{
    scope: string;
    command: SubmittedRefundCommand;
  } | null>(null);
  const current = useRef({ scope, allows, onComplete, onBusy });
  current.current = { scope, allows, onComplete, onBusy };
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      current.current.onBusy?.(false);
    };
  }, []);

  const perform = async (candidate?: RefundCommand, message?: string) => {
    const saved = pending.current;
    const command = saved?.command ?? candidate;
    const expectedScope = saved?.scope ?? scope;
    if (
      !command ||
      lock.current ||
      halted.current ||
      !mounted.current ||
      current.current.scope !== expectedScope ||
      !current.current.allows(command)
    )
      return;
    // A new command must never replace a possibly committed intent.
    if (candidate && saved) return;
    lock.current = true;
    setBusy(true);
    current.current.onBusy?.(true);
    setError("");
    try {
      if (
        !saved &&
        !(await confirmAction(message ?? "Enregistrer cette décision ?"))
      )
        return;
      if (
        !mounted.current ||
        current.current.scope !== expectedScope ||
        !current.current.allows(command)
      )
        return;
      const submitted = saved?.command ?? {
        ...command,
        mutationId: crypto.randomUUID(),
      };
      pending.current = { scope: expectedScope, command: submitted };
      const result = await send(submitted).unwrap();
      if (!confirmedResult(command, result))
        throw new Error("Unexpected review response");
      if (!mounted.current) return;
      pending.current = null;
      setUncertain(false);
      halted.current = true;
      setBlocked(true);
      current.current.onComplete(result);
    } catch (failure) {
      if (!mounted.current) return;
      const definitive = definitiveFailure(failure);
      if (definitive) {
        pending.current = null;
        halted.current = true;
        setBlocked(true);
      }
      setUncertain(!definitive && !!pending.current);
      setError(refundError(failure));
    } finally {
      lock.current = false;
      if (mounted.current) {
        setBusy(false);
        current.current.onBusy?.(false);
      }
    }
  };
  return {
    busy,
    error,
    uncertain,
    blocked,
    frozen: busy || uncertain || blocked,
    execute: (command: RefundCommand, message: string) =>
      perform(command, message),
    retry: () => perform(),
  };
}

import type { CybaraMobileApi, MobileMessageImage, SessionMessageSummary } from "./api";

interface MobileChatSubmission {
  sessionId: string;
  message: string;
  images: MobileMessageImage[];
  previousMessageIds: string[];
  clientPendingId: string | null;
}

function matchesSubmittedMessage(
  message: SessionMessageSummary,
  submission: MobileChatSubmission
): boolean {
  if (
    message.role !== "user" ||
    message.content !== submission.message ||
    submission.previousMessageIds.includes(message.id)
  ) {
    return false;
  }
  const images = message.images ?? [];
  return (
    images.length === submission.images.length &&
    images.every((image, index) => {
      const submitted = submission.images[index];
      if (!submitted) return false;
      return image.data
        ? image.data === submitted.data
        : Boolean(image.url && image.url === submitted.url);
    })
  );
}

type RecoveryApi = Pick<CybaraMobileApi, "session" | "pendingChatMessages"> &
  Partial<Pick<CybaraMobileApi, "sessionStatus">>;

async function mobileChatSubmissionWasReceived(
  api: RecoveryApi,
  submission: MobileChatSubmission,
  activeRunMayBeSubmission: boolean
): Promise<boolean> {
  const [session, pending, status] = await Promise.allSettled([
    api.session(submission.sessionId),
    api.pendingChatMessages(submission.sessionId),
    activeRunMayBeSubmission
      ? (api.sessionStatus?.(submission.sessionId) ?? Promise.resolve(null))
      : Promise.resolve(null),
  ]);
  if (
    status.status === "fulfilled" &&
    status.value &&
    (status.value.active === true || status.value.activeSessionIds.includes(submission.sessionId))
  ) {
    return true;
  }
  if (
    session.status === "fulfilled" &&
    session.value.messages.some((message) => matchesSubmittedMessage(message, submission))
  ) {
    return true;
  }
  return (
    submission.clientPendingId !== null &&
    pending.status === "fulfilled" &&
    pending.value.pendingMessages.some(
      (message) =>
        message.sessionId === submission.sessionId &&
        message.clientPendingId === submission.clientPendingId
    )
  );
}

interface MobileChatRecoveryActions {
  offerRestore: (restore: () => void) => void;
  restoreText: (value: string) => void;
  restoreImages: (images: MobileMessageImage[]) => void;
}

export async function recoverMobileChatSubmission(
  api: RecoveryApi,
  submission: MobileChatSubmission,
  actions: MobileChatRecoveryActions,
  activeRunMayBeSubmission = false
): Promise<boolean> {
  if (await mobileChatSubmissionWasReceived(api, submission, activeRunMayBeSubmission)) return true;
  actions.offerRestore(() => {
    actions.restoreText(submission.message);
    actions.restoreImages(submission.images);
  });
  return false;
}

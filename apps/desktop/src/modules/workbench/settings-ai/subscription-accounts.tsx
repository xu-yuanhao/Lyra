import { t } from "@workbench/i18n";
import { AppButton, AppInput, AppStatusMessage } from "@renderer/ui/components";
import { useSubscriptionRouteLogin } from "./use-subscription-route-login";

export function SubscriptionRouteLogin(props: Parameters<typeof useSubscriptionRouteLogin>[0]) {
  const login = useSubscriptionRouteLogin(props);
  return login === null ? null : <SubscriptionRouteLoginView {...login} />;
}

function SubscriptionRouteLoginView({
  accountName, accountAvatar, account, setAccount, callback, setCallback,
  busy, userCode, authUrl, flowId, message, start, complete, showAccountInput, canBorrowLogin
}: NonNullable<ReturnType<typeof useSubscriptionRouteLogin>>) {
  return (
    <div className="lyra-settings-ai-field lyra-settings-ai-field-span-2">
      {accountName === null ? null : (
        <span className="lyra-settings-ai-model-discovery-action-row">
          {accountAvatar === null ? null : (
            <img
              alt=""
              className="lyra-settings-ai-account-avatar"
              src={accountAvatar}
            />
          )}
          <span>{accountName}</span>
        </span>
      )}
      {showAccountInput ? (
        <AppInput
          className="lyra-settings-ai-input"
          aria-label={t("settings.aiSubscriptionAccount")}
          placeholder={t("settings.aiSubscriptionAccount")}
          value={account}
          onChange={(event) => setAccount(event.target.value)}
        />
      ) : null}
      <span className="lyra-settings-ai-model-discovery-action-row">
        <AppButton
          variant="outline"
          size="md"
          type="button"
          disabled={busy}
          onClick={start}
        >
          {t("settings.aiSubscriptionLogin")}
        </AppButton>
        {canBorrowLogin ? (
          <AppButton
            variant="ghost"
            size="md"
            type="button"
            disabled={busy}
            onClick={() => complete(true)}
          >
            {t("settings.aiSubscriptionBorrow")}
          </AppButton>
        ) : null}
      </span>
      {userCode === null && authUrl === null && flowId === null ? null : (
        <>
          {userCode === null ? null : <strong>{userCode}</strong>}
          {authUrl === null ? null : <span>{authUrl}</span>}
          <AppInput
            className="lyra-settings-ai-input"
            aria-label={t("settings.aiSubscriptionCallback")}
            placeholder={t("settings.aiSubscriptionCallback")}
            value={callback}
            onChange={(event) => setCallback(event.target.value)}
          />
          <AppButton
            variant="default"
            size="md"
            type="button"
            disabled={busy}
            onClick={() => complete(false)}
          >
            {t("settings.aiSubscriptionConfirm")}
          </AppButton>
        </>
      )}
      {message === null ? null : (
        <AppStatusMessage tone="neutral">{message}</AppStatusMessage>
      )}
    </div>
  );
}

import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from "react";
import type {
  AgentProviderIconResolveRequest,
  AgentProviderIconResolveResponse
} from "../../shared/agent";

export type ProviderIconResolver = (
  request: AgentProviderIconResolveRequest
) => Promise<AgentProviderIconResolveResponse>;

const ProviderIconResolverContext = createContext<ProviderIconResolver | null>(null);

export const ProviderIconResolverProvider = ({
  value,
  children
}: {
  readonly value: ProviderIconResolver | null;
  readonly children: ReactNode;
}) => createElement(ProviderIconResolverContext.Provider, { value }, children);

export const useProviderIconResolver = (): ProviderIconResolver | null =>
  useContext(ProviderIconResolverContext);

export const useProviderSiteIcon = (
  baseUrl: string | undefined,
  shouldResolveSiteIcon: boolean,
  resolverOverride?: ProviderIconResolver | null
) => {
  const contextResolver = useProviderIconResolver();
  const resolver = resolverOverride !== undefined ? resolverOverride : contextResolver;
  const [siteIconUrl, setSiteIconUrl] = useState<string | null>(null);
  useEffect(() => {
    setSiteIconUrl(null);
    if (
      resolver === null
      || !shouldResolveSiteIcon
      || (baseUrl?.trim() ?? "").length === 0
    ) {
      return;
    }
    let cancelled = false;
    void resolver({ baseUrl: baseUrl! })
      .then((response) => {
        if (!cancelled) {
          setSiteIconUrl(response.iconUrl);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSiteIconUrl(null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [baseUrl, resolver, shouldResolveSiteIcon]);
  return { siteIconUrl, clearSiteIcon: () => setSiteIconUrl(null) };
};

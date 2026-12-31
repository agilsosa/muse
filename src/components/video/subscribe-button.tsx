import { BellSimple, Check } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useSession } from "../../lib/auth/session";
import {
  subscribeChannel,
  subscriptionsQuery,
  unsubscribeChannel,
  type SubscriptionsResponse,
} from "../../lib/library/subscriptions";
import { Button, type ButtonVariant } from "../ui";

export function SubscribeButton({
  channel,
  size = "sm",
  unsubscribedVariant = "primary",
  className = "",
}: {
  channel: {
    id: string;
    name: string;
    handle?: string | null;
    thumbnail?: string | null;
  };
  size?: "sm" | "md";
  unsubscribedVariant?: ButtonVariant;
  className?: string;
}) {
  const { data: session } = useSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const subs = useQuery({
    ...subscriptionsQuery(),
    enabled: Boolean(session),
  });

  const isSubscribed = Boolean(
    session && subs.data?.subscriptions.some((item) => item.channelId === channel.id),
  );

  const mutation = useMutation({
    mutationFn: async (nextSubscribed: boolean) => {
      if (nextSubscribed) {
        await subscribeChannel(channel);
      } else {
        await unsubscribeChannel(channel.id);
      }
      return nextSubscribed;
    },
    onMutate: async (nextSubscribed) => {
      await queryClient.cancelQueries({ queryKey: ["subscriptions"] });
      const previous = queryClient.getQueryData<SubscriptionsResponse>(["subscriptions"]);

      queryClient.setQueryData<SubscriptionsResponse>(["subscriptions"], (old) => {
        const list = old?.subscriptions ?? [];
        if (nextSubscribed) {
          const without = list.filter((item) => item.channelId !== channel.id);
          return {
            subscriptions: [
              {
                channelId: channel.id,
                name: channel.name,
                handle: channel.handle ?? null,
                thumbnail: channel.thumbnail ?? null,
                createdAt: Date.now(),
              },
              ...without,
            ],
          };
        }
        return {
          subscriptions: list.filter((item) => item.channelId !== channel.id),
        };
      });

      return { previous };
    },
    onError: (_err, _next, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["subscriptions"], context.previous);
      }
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
    },
  });

  function handleClick() {
    if (!session) {
      void navigate({ to: "/sign-in" });
      return;
    }
    mutation.mutate(!isSubscribed);
  }

  return (
    <Button
      size={size}
      variant={isSubscribed ? "secondary" : unsubscribedVariant}
      onClick={handleClick}
      disabled={mutation.isPending}
      aria-pressed={isSubscribed}
      title={
        !session
          ? "Sign in to subscribe"
          : isSubscribed
            ? `Unsubscribe from ${channel.name}`
            : `Subscribe to ${channel.name}`
      }
      className={className}
    >
      {isSubscribed ? (
        <>
          <Check size={14} weight="bold" aria-hidden />
          Subscribed
        </>
      ) : (
        <>
          <BellSimple size={14} aria-hidden />
          Subscribe
        </>
      )}
    </Button>
  );
}

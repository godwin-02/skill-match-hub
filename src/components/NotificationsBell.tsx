// Task 5.2: date-grouped notifications, "Load more" pagination, "9+" badge, mark-as-read on click

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell, Check, Trash2, ChevronDown } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatDistanceToNow, isToday, isYesterday } from "date-fns";
import { cn } from "@/lib/utils";
import { useNotifications, Notification } from "@/hooks/useNotifications";
import { getNotificationIcon } from "@/lib/notificationUtils";

const PAGE_SIZE = 20;

/** Group notifications into Today / Yesterday / Earlier */
function groupByDate(items: Notification[]): Array<{ label: string; items: Notification[] }> {
  const today: Notification[] = [];
  const yesterday: Notification[] = [];
  const earlier: Notification[] = [];

  for (const n of items) {
    const d = new Date(n.created_at);
    if (isToday(d)) today.push(n);
    else if (isYesterday(d)) yesterday.push(n);
    else earlier.push(n);
  }

  return [
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Earlier", items: earlier },
  ].filter((g) => g.items.length > 0);
}

export const NotificationsBell = () => {
  const { role } = useAuth();
  const navigate = useNavigate();
  const { items, unreadCount, markOne, markAllRead, deleteOne } = useNotifications();

  // Pagination: show PAGE_SIZE at a time
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const notifPageHref =
    role === "admin" ? "/admin/notifications"
    : role === "company" ? "/recruiter/notifications"
    : "/student/notifications";

  const visible = items.slice(0, visibleCount);
  const groups = groupByDate(visible);
  const hasMore = visibleCount < items.length;

  const handleNotifClick = (n: Notification) => {
    if (!n.read_at) markOne(n.id);
    if (n.link) navigate(n.link);
  };

  return (
    <Popover onOpenChange={(open) => { if (open) setVisibleCount(PAGE_SIZE); }}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label="Notifications">
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 h-5 min-w-[1.25rem] px-1 rounded-full bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent className="w-[340px] p-0" align="end">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" />
            <span className="font-semibold text-sm">Notifications</span>
            {unreadCount > 0 && (
              <span className="h-5 min-w-[1.25rem] px-1 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </div>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1"
              onClick={markAllRead}
              aria-label="Mark all notifications as read"
            >
              <Check className="h-3 w-3" />
              Mark all read
            </Button>
          )}
        </div>

        {/* Date-grouped list */}
        <ScrollArea className="max-h-[420px]">
          {visible.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Bell className="h-8 w-8 mx-auto text-muted-foreground opacity-30" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">You're all caught up 🎉</p>
            </div>
          ) : (
            <div>
              {groups.map((group) => (
                <div key={group.label}>
                  {/* Date group header */}
                  <div className="px-4 py-1.5 bg-muted/40 border-b border-border/50">
                    <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                      {group.label}
                    </span>
                  </div>
                  <ul className="divide-y divide-border/50">
                    {group.items.map((n) => {
                      const Icon = getNotificationIcon(n.type);
                      const isUnread = !n.read_at;
                      return (
                        <li key={n.id}>
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => handleNotifClick(n)}
                            onKeyDown={(e) => e.key === 'Enter' && handleNotifClick(n)}
                            className={cn(
                              "flex items-start gap-3 px-4 py-3 hover:bg-muted/40 transition-colors cursor-pointer group relative",
                              isUnread && "bg-primary/[0.03]"
                            )}
                          >
                            {/* Unread dot */}
                            {isUnread && (
                              <span
                                className="absolute left-1.5 top-4 h-1.5 w-1.5 rounded-full bg-primary shrink-0"
                                aria-label="Unread"
                              />
                            )}

                            {/* Icon */}
                            <div className={cn(
                              "h-8 w-8 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                              isUnread ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                            )} aria-hidden="true">
                              <Icon className="h-4 w-4" />
                            </div>

                            {/* Content */}
                            <div className="flex-1 min-w-0">
                              <p className={cn("text-sm leading-tight", isUnread && "font-semibold")}>
                                {n.title}
                              </p>
                              {n.body && (
                                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.body}</p>
                              )}
                              <p className="text-[10px] text-muted-foreground mt-1">
                                {formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}
                              </p>
                            </div>

                            {/* Delete on hover */}
                            <button
                              onClick={(e) => { e.stopPropagation(); deleteOne(n.id); }}
                              className="opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive p-0.5 shrink-0"
                              aria-label="Delete notification"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}

              {/* Load more */}
              {hasMore && (
                <div className="px-4 py-3 border-t border-border">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-xs gap-1 text-muted-foreground"
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  >
                    <ChevronDown className="h-3.5 w-3.5" />
                    Load more ({items.length - visibleCount} remaining)
                  </Button>
                </div>
              )}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
};

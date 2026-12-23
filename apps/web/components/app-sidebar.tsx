'use client';

import { useQuery } from '@tanstack/react-query';
import { Button } from '@workspace/ui/components/button';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  useSidebar,
} from '@workspace/ui/components/sidebar';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BellRing,
  Briefcase,
  Building2,
  CalendarClock,
  FileText,
  Home,
  MessageSquare,
  Plus,
  ScrollText,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
} from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import type React from 'react';
import { useWorkspaceAccess } from '@/lib/access';
import { notificationUnreadCountQuery } from '@/lib/queries';
import { useChat } from './chat/chat-provider';
import { NavMain } from './nav-main';
import { NavProjects } from './nav-projects';
import { NavSecondary } from './nav-secondary';
import { NavUser } from './nav-user';
import { TeamSwitcher } from './team-switcher';

const navigation = [
  { title: 'Dashboard', url: '/', icon: Home },
  { title: 'Chat', url: '/chat', icon: MessageSquare },
  { title: 'Capacity', url: '/capacity', icon: CalendarClock },
  { title: 'Notifications', url: '/notifications', icon: Bell },
];

const management = [
  { title: 'Developers', url: '/developers', icon: Users },
  { title: 'Clients', url: '/clients', icon: Building2 },
  { title: 'Assignments', url: '/assignments', icon: Briefcase },
  { title: 'Contracts', url: '/contracts', icon: FileText },
  { title: 'Performance', url: '/performance', icon: TrendingUp },
];

const administration = [
  { title: 'Users', url: '/admin/users', icon: ShieldCheck },
  { title: 'Escalations', url: '/admin/escalations', icon: BellRing },
  { title: 'Audit log', url: '/admin/audit-logs', icon: ScrollText },
];

const capabilities = [
  { title: 'Match talent', icon: UserPlus, query: 'Find the best developers for a new project' },
  { title: 'Utilization', icon: BarChart3, query: 'What is our current utilization rate?' },
  { title: 'Alerts', icon: AlertTriangle, query: 'Show all active risk alerts' },
];

export function AppSidebar(props: React.ComponentProps<typeof Sidebar>) {
  const { isAdmin } = useWorkspaceAccess();
  const unreadNotifications = useQuery({
    ...notificationUnreadCountQuery(),
    refetchInterval: 30_000,
  });
  const { isMobile, setOpenMobile } = useSidebar();
  const pathname = usePathname();
  const router = useRouter();
  const {
    conversations,
    conversationsLoading,
    conversationId,
    loadConversation,
    newChat,
    sendMessage,
    deleteConversation,
  } = useChat();
  const close = () => isMobile && setOpenMobile(false);

  const goToChat = (query?: string) => {
    close();
    if (pathname !== '/chat') router.push('/chat');
    if (query) void sendMessage(query);
  };

  const isCurrent = (url: string) => pathname === url || pathname.startsWith(`${url}/`);

  return (
    <Sidebar variant="inset" collapsible="icon" {...props}>
      <SidebarHeader>
        <TeamSwitcher />
      </SidebarHeader>
      <SidebarContent>
        <div className="px-2 pt-2">
          <Button
            className="w-full justify-start gap-2 group-data-[collapsible=icon]:size-8! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-2!"
            onClick={() => {
              close();
              newChat();
              goToChat();
            }}
          >
            <Plus className="size-4" />
            <span className="group-data-[collapsible=icon]:hidden">New Chat</span>
          </Button>
        </div>
        <NavMain
          items={navigation.map((item) => ({
            ...item,
            isActive: isCurrent(item.url),
            badge: item.url === '/notifications' ? unreadNotifications.data?.unread : undefined,
          }))}
        />
        <NavMain
          label="Manage"
          items={management.map((item) => ({
            ...item,
            isActive: isCurrent(item.url),
          }))}
        />
        {isAdmin ? (
          <NavMain
            label="Administration"
            items={administration.map((item) => ({
              ...item,
              isActive: isCurrent(item.url),
            }))}
          />
        ) : null}
        <NavProjects
          conversations={conversations}
          activeId={conversationId}
          loading={conversationsLoading}
          onSelect={(id) => {
            close();
            void loadConversation(id);
            if (pathname !== '/chat') router.push('/chat');
          }}
          onDelete={(id) => void deleteConversation(id)}
        />
        <NavSecondary
          label="Quick actions"
          className="mt-auto"
          items={capabilities.map(({ title, icon, query }) => ({
            title,
            icon,
            onClick: () => goToChat(query),
          }))}
        />
      </SidebarContent>
      <SidebarFooter>
        <NavUser />
      </SidebarFooter>
    </Sidebar>
  );
}

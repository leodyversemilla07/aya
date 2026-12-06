'use client';

import { useWorkspaceAccess } from '@/lib/access';
import { apiRequest } from '@/lib/api';
import { escalationChannelsQuery, escalationPoliciesQuery, queryKeys } from '@/lib/queries';
import type {
  EscalationAlertType,
  EscalationChannelRecord,
  EscalationPolicyRecord,
  EscalationSeverity,
} from '@/lib/types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';
import { Card } from '@workspace/ui/components/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@workspace/ui/components/table';
import { Bell, Pencil, Plus, Trash2, Webhook } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  ConfirmDelete,
  EmptyRows,
  LoadingRows,
  ManagementPage,
  QueryError,
} from '../management/ui';

const ALERT_TYPES: Array<{ value: EscalationAlertType; label: string }> = [
  { value: 'all', label: 'All alert types' },
  { value: 'bench', label: 'Bench alerts' },
  { value: 'contract', label: 'Contract alerts' },
  { value: 'performance', label: 'Performance alerts' },
];

const SEVERITIES: Array<{ value: EscalationSeverity; label: string }> = [
  { value: 'low', label: 'Low and above' },
  { value: 'medium', label: 'Medium and above' },
  { value: 'high', label: 'High only' },
];

const AFTER_MINUTES = [15, 30, 60, 120, 240, 480, 1440];
const REPEAT_MINUTES = [0, 30, 60, 120, 240, 720, 1440];

function minutesLabel(minutes: number): string {
  if (minutes === 0) return 'Never';
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  return Number.isInteger(hours) ? `${hours} h` : `${hours.toFixed(1)} h`;
}

interface ChannelFormState {
  name: string;
  webhookUrl: string;
  webhookSecret: string;
}

const EMPTY_CHANNEL: ChannelFormState = { name: '', webhookUrl: '', webhookSecret: '' };

interface PolicyFormState {
  name: string;
  alertType: EscalationAlertType;
  minSeverity: EscalationSeverity;
  escalateAfterMinutes: number;
  repeatMinutes: number;
  channelIds: string[];
}

function policyFormFrom(policy?: EscalationPolicyRecord | null): PolicyFormState {
  return {
    name: policy?.name ?? '',
    alertType: policy?.alertType ?? 'all',
    minSeverity: policy?.minSeverity ?? 'medium',
    escalateAfterMinutes: policy?.escalateAfterMinutes ?? 60,
    repeatMinutes: policy?.repeatMinutes ?? 0,
    channelIds: policy?.channels.map((channel) => channel.id) ?? [],
  };
}

export function EscalationsPage() {
  const { isAdmin } = useWorkspaceAccess();
  const queryClient = useQueryClient();
  const channels = useQuery(escalationChannelsQuery());
  const policies = useQuery(escalationPoliciesQuery());

  const [channelDialogOpen, setChannelDialogOpen] = useState(false);
  const [channelEditing, setChannelEditing] = useState<EscalationChannelRecord | null>(null);
  const [channelForm, setChannelForm] = useState<ChannelFormState>(EMPTY_CHANNEL);
  const [policyDialogOpen, setPolicyDialogOpen] = useState(false);
  const [policyEditing, setPolicyEditing] = useState<EscalationPolicyRecord | null>(null);
  const [policyForm, setPolicyForm] = useState<PolicyFormState>(() => policyFormFrom());
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (channelDialogOpen) {
      setChannelForm(
        channelEditing
          ? {
              name: channelEditing.name,
              webhookUrl: channelEditing.webhookUrl,
              webhookSecret: '',
            }
          : EMPTY_CHANNEL,
      );
    }
  }, [channelDialogOpen, channelEditing]);

  useEffect(() => {
    if (policyDialogOpen) {
      setPolicyForm(policyFormFrom(policyEditing));
    }
  }, [policyDialogOpen, policyEditing]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.escalationChannels }),
      queryClient.invalidateQueries({ queryKey: queryKeys.escalationPolicies }),
    ]);
  };

  const channelSave = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        name: channelForm.name.trim(),
        webhookUrl: channelForm.webhookUrl.trim(),
      };
      if (channelForm.webhookSecret.trim()) body.webhookSecret = channelForm.webhookSecret.trim();
      if (channelEditing) {
        return apiRequest(`/admin/escalations/channels/${channelEditing.id}`, {
          method: 'PATCH',
          body,
        });
      }
      return apiRequest('/admin/escalations/channels', { method: 'POST', body });
    },
    onSuccess: async () => {
      setChannelDialogOpen(false);
      setChannelEditing(null);
      setActionError(null);
      await invalidate();
    },
    onError: (error: Error) => setActionError(error.message),
  });

  const channelDelete = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/admin/escalations/channels/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setActionError(null);
      await invalidate();
    },
    onError: (error: Error) => setActionError(error.message),
  });

  const policySave = useMutation({
    mutationFn: (form: PolicyFormState) => {
      if (policyEditing) {
        return apiRequest(`/admin/escalations/policies/${policyEditing.id}`, {
          method: 'PATCH',
          body: form,
        });
      }
      return apiRequest('/admin/escalations/policies', { method: 'POST', body: form });
    },
    onSuccess: async () => {
      setPolicyDialogOpen(false);
      setPolicyEditing(null);
      setActionError(null);
      await invalidate();
    },
    onError: (error: Error) => setActionError(error.message),
  });

  const policyDelete = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/admin/escalations/policies/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setActionError(null);
      await invalidate();
    },
    onError: (error: Error) => setActionError(error.message),
  });

  const saving = channelSave.isPending || policySave.isPending;
  const canSubmitPolicy = policyForm.name.trim() !== '' && policyForm.channelIds.length > 0;

  return (
    <ManagementPage
      title="Escalations"
      subtitle="Alert escalation policies"
      description="Escalate open alerts that stay unhandled to webhook channels. Each escalation is delivered through the same signed, retried outbox as lifecycle events."
      action={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setChannelEditing(null);
              setChannelDialogOpen(true);
            }}
          >
            <Webhook />
            Add channel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              setPolicyEditing(null);
              setPolicyDialogOpen(true);
            }}
          >
            <Bell />
            Add policy
          </Button>
        </div>
      }
    >
      {actionError ? <QueryError message={actionError} /> : null}

      <section className="space-y-3" aria-labelledby="channels-heading">
        <div>
          <h2 id="channels-heading" className="text-lg font-semibold tracking-tight">
            Channels
          </h2>
          <p className="text-sm text-muted-foreground">
            Webhook destinations that receive escalated alerts. Signing secrets are write-only.
          </p>
        </div>
        <Card className="overflow-hidden py-0">
          {channels.isPending ? (
            <LoadingRows label="Loading channels…" />
          ) : channels.error ? (
            <QueryError message={channels.error.message} />
          ) : channels.data.length === 0 ? (
            <EmptyRows message="No escalation channels yet. Add one to start escalating." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Webhook URL</TableHead>
                  <TableHead>Secret</TableHead>
                  <TableHead>Status</TableHead>
                  {isAdmin ? <TableHead className="w-20 text-right">Actions</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {channels.data.map((channel) => (
                  <TableRow key={channel.id} data-testid="escalation-channel-row">
                    <TableCell className="font-medium">{channel.name}</TableCell>
                    <TableCell className="max-w-72 truncate font-mono text-xs">
                      {channel.webhookUrl}
                    </TableCell>
                    <TableCell>
                      <Badge variant={channel.webhookSecretConfigured ? 'secondary' : 'outline'}>
                        {channel.webhookSecretConfigured ? 'Configured' : 'Unsigned'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={channel.enabled ? 'default' : 'outline'}>
                        {channel.enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </TableCell>
                    {isAdmin ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${channel.name}`}
                            onClick={() => {
                              setChannelEditing(channel);
                              setChannelDialogOpen(true);
                            }}
                          >
                            <Pencil />
                          </Button>
                          <ConfirmDelete
                            title={`Delete ${channel.name}?`}
                            description="This removes the channel and stops escalations to it."
                            onConfirm={() => channelDelete.mutate(channel.id)}
                            pending={channelDelete.isPending}
                          />
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </section>

      <section className="space-y-3" aria-labelledby="policies-heading">
        <div>
          <h2 id="policies-heading" className="text-lg font-semibold tracking-tight">
            Policies
          </h2>
          <p className="text-sm text-muted-foreground">
            Match open alerts by type and severity, then escalate after a quiet period. Repeats can
            re-notify on an interval.
          </p>
        </div>
        <Card className="overflow-hidden py-0">
          {policies.isPending ? (
            <LoadingRows label="Loading policies…" />
          ) : policies.error ? (
            <QueryError message={policies.error.message} />
          ) : policies.data.length === 0 ? (
            <EmptyRows message="No escalation policies yet." />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Matches</TableHead>
                  <TableHead>Escalate after</TableHead>
                  <TableHead>Repeat</TableHead>
                  <TableHead>Channels</TableHead>
                  <TableHead>Status</TableHead>
                  {isAdmin ? <TableHead className="w-20 text-right">Actions</TableHead> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {policies.data.map((policy) => (
                  <TableRow key={policy.id} data-testid="escalation-policy-row">
                    <TableCell className="font-medium">{policy.name}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {policy.alertType === 'all' ? 'Any type' : `${policy.alertType} alerts`} ·{' '}
                      {policy.minSeverity}+
                    </TableCell>
                    <TableCell>{minutesLabel(policy.escalateAfterMinutes)}</TableCell>
                    <TableCell>{minutesLabel(policy.repeatMinutes)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {policy.channels.map((channel) => (
                          <Badge key={channel.id} variant="outline">
                            {channel.name}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={policy.enabled ? 'default' : 'outline'}>
                        {policy.enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </TableCell>
                    {isAdmin ? (
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${policy.name}`}
                            onClick={() => {
                              setPolicyEditing(policy);
                              setPolicyDialogOpen(true);
                            }}
                          >
                            <Pencil />
                          </Button>
                          <ConfirmDelete
                            title={`Delete ${policy.name}?`}
                            description="This removes the policy and stops its escalations."
                            onConfirm={() => policyDelete.mutate(policy.id)}
                            pending={policyDelete.isPending}
                          />
                        </div>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </section>

      <Dialog
        open={channelDialogOpen}
        onOpenChange={(open) => {
          setChannelDialogOpen(open);
          if (!open) setChannelEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{channelEditing ? 'Edit channel' : 'Add channel'}</DialogTitle>
            <DialogDescription>
              Webhook destinations receive escalated alerts. Configure a secret to sign deliveries.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <label htmlFor="channel-name" className="text-sm font-medium">
              Name
            </label>
            <Input
              id="channel-name"
              value={channelForm.name}
              onChange={(event) =>
                setChannelForm((form) => ({ ...form, name: event.target.value }))
              }
              placeholder="ops-webhook"
              maxLength={80}
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="channel-url" className="text-sm font-medium">
              Webhook URL
            </label>
            <Input
              id="channel-url"
              value={channelForm.webhookUrl}
              onChange={(event) =>
                setChannelForm((form) => ({ ...form, webhookUrl: event.target.value }))
              }
              placeholder="https://ops.example.test/aya"
              inputMode="url"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="channel-secret" className="text-sm font-medium">
              Signing secret{' '}
              {channelEditing?.webhookSecretConfigured ? '(leave blank to keep)' : '(optional)'}
            </label>
            <Input
              id="channel-secret"
              value={channelForm.webhookSecret}
              onChange={(event) =>
                setChannelForm((form) => ({ ...form, webhookSecret: event.target.value }))
              }
              placeholder="At least 16 characters"
              maxLength={200}
            />
          </div>
          {channelSave.isError ? <QueryError message={channelSave.error.message} /> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setChannelDialogOpen(false);
                setChannelEditing(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || !channelForm.name.trim() || !channelForm.webhookUrl.trim()}
              onClick={() => channelSave.mutate()}
            >
              {channelEditing ? 'Save changes' : 'Create channel'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={policyDialogOpen}
        onOpenChange={(open) => {
          setPolicyDialogOpen(open);
          if (!open) setPolicyEditing(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{policyEditing ? 'Edit policy' : 'Add policy'}</DialogTitle>
            <DialogDescription>
              Escalate open alerts that stay unhandled for too long to the selected channels.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1">
            <label htmlFor="policy-name" className="text-sm font-medium">
              Name
            </label>
            <Input
              id="policy-name"
              value={policyForm.name}
              onChange={(event) => setPolicyForm((form) => ({ ...form, name: event.target.value }))}
              placeholder="Stale high alerts"
              maxLength={80}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="policy-type">
                Alert type
              </label>
              <Select
                value={policyForm.alertType}
                onValueChange={(value) =>
                  setPolicyForm((form) => ({
                    ...form,
                    alertType: (value ?? 'all') as EscalationAlertType,
                  }))
                }
              >
                <SelectTrigger id="policy-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALERT_TYPES.map((type) => (
                    <SelectItem key={type.value} value={type.value}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="policy-severity">
                Minimum severity
              </label>
              <Select
                value={policyForm.minSeverity}
                onValueChange={(value) =>
                  setPolicyForm((form) => ({
                    ...form,
                    minSeverity: (value ?? 'medium') as EscalationSeverity,
                  }))
                }
              >
                <SelectTrigger id="policy-severity" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((severity) => (
                    <SelectItem key={severity.value} value={severity.value}>
                      {severity.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="policy-after">
                Escalate after
              </label>
              <Select
                value={String(policyForm.escalateAfterMinutes)}
                onValueChange={(value) =>
                  setPolicyForm((form) => ({ ...form, escalateAfterMinutes: Number(value) }))
                }
              >
                <SelectTrigger id="policy-after" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AFTER_MINUTES.map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutesLabel(minutes)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium" htmlFor="policy-repeat">
                Repeat
              </label>
              <Select
                value={String(policyForm.repeatMinutes)}
                onValueChange={(value) =>
                  setPolicyForm((form) => ({ ...form, repeatMinutes: Number(value) }))
                }
              >
                <SelectTrigger id="policy-repeat" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REPEAT_MINUTES.map((minutes) => (
                    <SelectItem key={minutes} value={String(minutes)}>
                      {minutesLabel(minutes)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1">
            <span className="text-sm font-medium">Channels</span>
            <div className="flex flex-col gap-1">
              {(channels.data ?? []).map((channel) => {
                const checked = policyForm.channelIds.includes(channel.id);
                return (
                  <label
                    key={channel.id}
                    className="flex items-center gap-2 rounded-md border border-border px-2 py-1.5 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPolicyForm((form) => ({
                          ...form,
                          channelIds: checked
                            ? form.channelIds.filter((id) => id !== channel.id)
                            : [...form.channelIds, channel.id],
                        }))
                      }
                    />
                    {channel.name}
                  </label>
                );
              })}
              {(channels.data ?? []).length === 0 ? (
                <p className="text-xs text-muted-foreground">Add a channel first.</p>
              ) : null}
            </div>
          </div>
          {policySave.isError ? <QueryError message={policySave.error.message} /> : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setPolicyDialogOpen(false);
                setPolicyEditing(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving || !canSubmitPolicy}
              onClick={() => policySave.mutate(policyForm)}
            >
              {policyEditing ? 'Save changes' : 'Create policy'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </ManagementPage>
  );
}

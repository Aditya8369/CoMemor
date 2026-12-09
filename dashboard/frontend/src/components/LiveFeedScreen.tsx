// SPDX-FileCopyrightText: 2026 Prasanna Sai S and CoMemor contributors
//
// SPDX-License-Identifier: GPL-3.0-only

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Activity, Pause, Play, Search, Trash2 } from 'lucide-react';
import type { LogEvent } from '../types.js';
import { PageHeader } from './shared/PageHeader.js';
import { Section } from './shared/Section.js';
import { Badge } from './shared/Badge.js';
import { EmptyState } from './shared/EmptyState.js';
import { CopyButton } from './shared/CopyButton.js';
import { formatDateTime, formatClock } from '../lib/format.js';
import {
  eventName,
  parseEventTime,
  severityOf,
  SEVERITY_LABEL,
  SEVERITY_TONE,
  type Severity,
} from '../lib/events.js';

interface Props {
  events: LogEvent[];
  isStreaming: boolean;
  onClear: () => void;
}

type FeedFilter = 'all' | 'record' | 'find' | 'verify' | 'quarantine';

function matchesFilter(e: LogEvent, filter: FeedFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'record':
      return Boolean(e.event?.includes('record'));
    case 'find':
      return Boolean(e.event?.includes('find'));
    case 'verify':
      return Boolean(e.event?.includes('verify'));
    case 'quarantine':
      return Boolean(e.quarantined || e.status?.includes('quarantine'));
    default:
      return true;
  }
}

const FILTERS: { id: FeedFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'record', label: 'Record failure' },
  { id: 'find', label: 'Find fix' },
  { id: 'verify', label: 'Verify fix' },
  { id: 'quarantine', label: 'Quarantine' },
];

const SEVERITIES: Array<Severity | 'all'> = ['all', 'error', 'warn', 'info', 'debug'];

function searchText(e: LogEvent): string {
  return [e.event, e.msg, e.command, e.repo, e.fingerprint, e.status]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

export function LiveFeedScreen({ events, isStreaming, onClear }: Props): ReactNode {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [severity, setSeverity] = useState<Severity | 'all'>('all');
  const [query, setQuery] = useState('');
  const [following, setFollowing] = useState(true);
  const [selected, setSelected] = useState<LogEvent | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);

  const q = query.trim().toLowerCase();
  const filteredEvents = useMemo(
    () =>
      events.filter(
        (e) =>
          matchesFilter(e, filter) &&
          (severity === 'all' || severityOf(e) === severity) &&
          (q === '' || searchText(e).includes(q)),
      ),
    [events, filter, severity, q],
  );
  const countFor = (f: FeedFilter): number => events.filter((e) => matchesFilter(e, f)).length;

  const virtualizer = useVirtualizer({
    count: filteredEvents.length,
    getScrollElement: () => feedRef.current,
    estimateSize: () => 52,
    overscan: 8,
  });

  useEffect(() => {
    if (following && filteredEvents.length > 0) {
      virtualizer.scrollToIndex(filteredEvents.length - 1);
    }
  }, [following, filteredEvents.length, virtualizer]);

  // Drop the selection if the event is no longer in the buffer (cleared or rotated out).
  useEffect(() => {
    if (selected && !events.includes(selected)) setSelected(null);
  }, [events, selected]);

  const hasEvents = events.length > 0;
  const live = isStreaming && following;

  const handleClear = () => {
    setSelected(null);
    onClear();
  };

  const detailFields = selected
    ? Object.entries(selected).filter(
        ([k]) => !['level', 'time', 'pid', 'event', 'msg'].includes(k),
      )
    : [];

  return (
    <>
      <PageHeader
        title="Live activity"
        description="Structured events from the CoMemor MCP server, streamed from the local log. Showing the last 100 events on connect, then new ones as they arrive."
        actions={
          <>
            <span className={`live-pill${live ? ' is-live' : ''}`} role="status">
              <span
                className={`status-dot ${isStreaming ? 'is-ok' : 'is-bad'}`}
                aria-hidden="true"
              />
              {!isStreaming ? 'Disconnected' : following ? 'Live' : 'Paused'}
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setFollowing((f) => !f)}
              aria-pressed={!following}
              title={following ? 'Stop following new events' : 'Jump to newest and follow'}
            >
              {following ? <Pause size={14} /> : <Play size={14} />}
              {following ? 'Pause following' : 'Resume following'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleClear}
              disabled={!hasEvents}
            >
              <Trash2 size={14} /> Clear
            </button>
          </>
        }
      />

      <div className="feed-layout">
        <Section flush>
          <div className="toolbar">
            <div className="search">
              <Search size={14} aria-hidden="true" />
              <input
                className="input"
                type="search"
                placeholder="Search event, command, repo, fingerprint"
                aria-label="Search events"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div className="segmented" role="group" aria-label="Filter by tool">
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                >
                  {f.label}
                  <span className="count">{countFor(f.id)}</span>
                </button>
              ))}
            </div>
            <select
              className="select"
              aria-label="Filter by severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value as Severity | 'all')}
            >
              {SEVERITIES.map((s) => (
                <option key={s} value={s}>
                  {s === 'all' ? 'All severities' : SEVERITY_LABEL[s]}
                </option>
              ))}
            </select>
          </div>

          {filteredEvents.length === 0 ? (
            <EmptyState
              icon={<Activity size={20} strokeWidth={1.5} />}
              title={
                hasEvents
                  ? 'No events match these filters'
                  : isStreaming
                    ? 'Waiting for events'
                    : 'Event stream disconnected'
              }
              description={
                hasEvents
                  ? `${String(events.length)} events are buffered. Clear the search or choose another filter.`
                  : isStreaming
                    ? 'Events appear when an agent calls record_failure_success, find_fix or verify_fix through the MCP server.'
                    : 'The console is trying to reconnect to the bridge event stream. Events recorded meanwhile are replayed on reconnect (last 100).'
              }
            />
          ) : (
            <div ref={feedRef} className="feed-scroll" role="log" aria-label="Event list">
              <div
                style={{ height: `${String(virtualizer.getTotalSize())}px`, position: 'relative' }}
              >
                {virtualizer.getVirtualItems().map((row) => {
                  const evt = filteredEvents[row.index];
                  if (!evt) return null;
                  const sev = severityOf(evt);
                  const when = parseEventTime(evt);
                  const isQ = Boolean(evt.quarantined || evt.status?.includes('quarantine'));
                  return (
                    <button
                      key={row.key}
                      type="button"
                      data-index={row.index}
                      ref={virtualizer.measureElement}
                      className={`feed-row${selected === evt ? ' is-selected' : ''}${sev === 'error' || isQ ? ' is-danger' : ''}`}
                      style={{
                        position: 'absolute',
                        top: 0,
                        left: 0,
                        transform: `translateY(${String(row.start)}px)`,
                      }}
                      onClick={() => {
                        setSelected(evt);
                        setFollowing(false);
                      }}
                      aria-pressed={selected === evt}
                    >
                      <span className="feed-time mono">{when ? formatClock(when) : '—'}</span>
                      <span>
                        <Badge tone={isQ ? 'danger' : SEVERITY_TONE[sev]}>
                          {isQ ? 'Quarantine' : SEVERITY_LABEL[sev]}
                        </Badge>
                      </span>
                      <span className="feed-msg">
                        <div className="feed-msg-text mono">{eventName(evt)}</div>
                        <div className="feed-fields">
                          {evt.command && <span className="mono">{evt.command}</span>}
                          {evt.status && (
                            <span>
                              <b>status</b> {evt.status}
                            </span>
                          )}
                          {typeof evt.matchCount === 'number' && (
                            <span>
                              <b>matches</b> {evt.matchCount}
                            </span>
                          )}
                        </div>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="table-foot">
            <span>
              Showing {filteredEvents.length} of {events.length} buffered events
            </span>
            <span>Buffer keeps the newest 200 · in this browser tab only</span>
          </div>
        </Section>

        <div className="feed-detail">
          <Section
            title="Event detail"
            actions={
              selected ? (
                <CopyButton
                  value={JSON.stringify(selected, null, 2)}
                  label="Copy event JSON"
                  withText
                />
              ) : undefined
            }
          >
            {!selected ? (
              <p className="muted" style={{ margin: 0 }}>
                Select an event to inspect its fields. Selecting pauses following so the list does
                not move.
              </p>
            ) : (
              <>
                <dl className="dl">
                  <dt>Event</dt>
                  <dd className="mono">{eventName(selected)}</dd>
                  <dt>Severity</dt>
                  <dd>{SEVERITY_LABEL[severityOf(selected)]}</dd>
                  <dt>Time</dt>
                  <dd className="mono">{formatDateTime(selected.time)}</dd>
                  {selected.msg && (
                    <>
                      <dt>Message</dt>
                      <dd>{selected.msg}</dd>
                    </>
                  )}
                  {detailFields.map(([k, v]) => (
                    <FieldRow key={k} name={k} value={v} />
                  ))}
                </dl>
              </>
            )}
          </Section>
        </div>
      </div>
    </>
  );
}

function FieldRow({ name, value }: { name: string; value: unknown }): ReactNode {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return (
    <>
      <dt>{name}</dt>
      <dd className="mono" style={{ wordBreak: 'break-all' }}>
        {text}
      </dd>
    </>
  );
}

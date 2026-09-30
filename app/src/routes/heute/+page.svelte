<script lang="ts">
  import { onMount } from 'svelte';
  import { listStudents, isPaused } from '$lib/repo';
  import { getLocal } from '$lib/db';
  import type { Student, Holiday } from '$lib/types';
  import { weekParity, toISODate } from '$lib/date';
  import { getHolidayForDate as getHoliday, listHolidays } from '$lib/holidays';

  type TodayItem = { student: Student; displayTime: string; isMakeup: boolean; key: string };

  const DAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const ISO_WEEKDAYS = [7, 1, 2, 3, 4, 5, 6]; // Sunday=7, Monday=1, etc.
  const LOOKAHEAD_DAYS = 14;

  let allStudents = $state<Student[]>([]);
  let loading = $state(true);
  let todayHoliday = $state<Holiday | null>(null);
  let upcomingHolidays = $state<Holiday[]>([]);

  const today = new Date();
  const todayISO = toISODate(today);

  onMount(async () => {
    const db = getLocal();
    const lastDay = new Date(today);
    lastDay.setDate(today.getDate() + LOOKAHEAD_DAYS);
    allStudents = await listStudents();
    todayHoliday = await getHoliday(todayISO, db);
    upcomingHolidays = await listHolidays(todayISO, toISODate(lastDay), db);
    loading = false;
  });

  function isHolidayOn(iso: string): boolean {
    return upcomingHolidays.some(h =>
      h.date ? h.date === iso : (!!h.dateFrom && !!h.dateTo && iso >= h.dateFrom && iso <= h.dateTo)
    );
  }

  function matchesSchedule(student: Student, date: Date): boolean {
    if (!student.schedule) {
      return student.lessonSlot?.trimStart().startsWith(DAYS[date.getDay()]) ?? false;
    }
    if (student.schedule.weekday !== ISO_WEEKDAYS[date.getDay()]) return false;
    const { cadence } = student.schedule;
    if (cadence === 'weekly') return true;
    if (cadence === 'biweekly-even') return weekParity(date) === 'even';
    if (cadence === 'biweekly-odd') return weekParity(date) === 'odd';
    return false;
  }

  function getMakeupDate(e: string | { date: string; time?: string }): string {
    return typeof e === 'string' ? e : e.date;
  }
  function getMakeupTime(e: string | { date: string; time?: string }, fallback: string): string {
    return typeof e === 'object' && e.time ? e.time : fallback;
  }

  // Termine eines Tages: reguläre nur an Nicht-Ferientagen, Nachholtermine immer
  function itemsForDate(date: Date, isHoliday: boolean): TodayItem[] {
    const iso = toISODate(date);
    const items: TodayItem[] = [];
    for (const s of allStudents) {
      if (isPaused(s, iso)) continue;
      const regularTime = s.schedule?.time || s.lessonSlot || '';
      if (!isHoliday && matchesSchedule(s, date)) {
        items.push({ student: s, displayTime: regularTime, isMakeup: false, key: s._id + ':regular' });
      }
      (s.makeupDates || []).forEach((entry, idx) => {
        if (getMakeupDate(entry) === iso) {
          const t = getMakeupTime(entry, regularTime);
          items.push({ student: s, displayTime: t, isMakeup: true, key: s._id + ':makeup:' + idx });
        }
      });
    }
    items.sort((a, b) => a.displayTime.localeCompare(b.displayTime));
    return items;
  }

  const todayItems = $derived(itemsForDate(today, !!todayHoliday));

  const otherStudents = $derived(
    allStudents.filter(s => !isPaused(s) && !todayItems.some(i => i.student._id === s._id))
  );

  // Nächster Tag mit Terminen — überspringt Ferien, kennt Nachholtermine
  const nextDayInfo = $derived.by(() => {
    for (let i = 1; i <= LOOKAHEAD_DAYS; i++) {
      const nextDate = new Date(today);
      nextDate.setDate(today.getDate() + i);
      const items = itemsForDate(nextDate, isHolidayOn(toISODate(nextDate)));
      if (items.length > 0) {
        return {
          dateStr: nextDate.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }),
          items
        };
      }
    }
    return null;
  });
</script>

<section class="space-y-6">
  <div>
    <h2 class="font-headline text-2xl font-extrabold text-on-surface tracking-tight">
      {DAYS[today.getDay()]}, {today.toLocaleDateString('de-DE', { day: 'numeric', month: 'long' })}
    </h2>
    <p class="text-sm text-outline mt-1">Unterricht heute</p>
  </div>

  {#if loading}
    <p class="text-center text-outline py-12">Laden…</p>
  {:else}
    {#if todayHoliday}
      <!-- Holiday State — reguläre Termine fallen aus, Nachholtermine finden trotzdem statt -->
      <div class="bg-surface-container-highest p-8 rounded-2xl text-center">
        <span class="material-symbols-outlined text-outline text-4xl block mb-3">event_available</span>
        <p class="text-on-surface-variant font-headline font-bold text-lg">Ferien · {todayHoliday.name}</p>
        <p class="text-sm text-outline mt-2">
          {todayItems.length === 0 ? 'Kein Unterricht heute.' : 'Kein regulärer Unterricht — nur Nachholtermine.'}
        </p>
      </div>
    {/if}

    {#if todayItems.length === 0}
      {#if !todayHoliday}
        <!-- Empty State - No lessons today -->
        <div class="bg-surface-container-highest p-8 rounded-2xl text-center">
          <span class="material-symbols-outlined text-outline text-4xl block mb-3">event_available</span>
          <p class="text-on-surface-variant font-headline font-bold text-lg">Heute kein Unterricht</p>
        </div>

        <!-- Next school day info -->
        {#if nextDayInfo}
          <div class="mt-6">
            <p class="text-[11px] uppercase tracking-[0.2em] text-outline font-bold mb-4">
              Nächstes Mal · {nextDayInfo.dateStr}
            </p>
            <div class="flex flex-col gap-4">
              {#each nextDayInfo.items as item (item.key)}
                <a
                  href="/s/{item.student._id}"
                  class="bg-surface-container-highest p-5 rounded-xl flex items-center justify-between active:scale-[0.98] transition-transform"
                >
                  <div class="flex items-center gap-4">
                    <div class="h-11 w-11 rounded-full bg-surface-container-low flex items-center justify-center border border-outline-variant/20">
                      <span class="material-symbols-outlined text-outline">person</span>
                    </div>
                    <div>
                      <h3 class="font-headline font-bold text-on-surface">{item.student.name}</h3>
                      <p class="text-sm text-outline">
                        {item.displayTime || 'Kein Termin'}
                        {#if item.isMakeup}
                          <span class="text-primary font-bold"> · Nachholtermin</span>
                        {/if}
                      </p>
                    </div>
                  </div>
                  <span class="material-symbols-outlined text-outline-variant">chevron_right</span>
                </a>
              {/each}
            </div>
          </div>
        {/if}
      {/if}
    {:else}
      <!-- Students today -->
      <div class="flex flex-col gap-4">
        {#each todayItems as item (item.key)}
          <a
            href="/s/{item.student._id}"
            class="bg-surface-container-highest p-5 rounded-xl flex items-center justify-between active:scale-[0.98] transition-transform shadow-primary"
          >
            <div class="flex items-center gap-4">
              <div class="h-11 w-11 rounded-full bg-surface-container-low flex items-center justify-center border border-primary/20">
                <span class="material-symbols-outlined text-primary">person</span>
              </div>
              <div>
                <h3 class="font-headline font-bold text-on-surface">{item.student.name}</h3>
                <p class="text-sm text-outline">
                  {item.displayTime}
                  {#if item.isMakeup}
                    <span class="text-primary font-bold"> · Nachholtermin</span>
                  {/if}
                </p>
              </div>
            </div>
            <span class="material-symbols-outlined text-outline-variant">chevron_right</span>
          </a>
        {/each}
      </div>
    {/if}
  {/if}

  {#if otherStudents.length > 0 && !loading && !todayHoliday}
    <details class="mt-8">
      <summary class="text-[11px] uppercase tracking-[0.2em] text-outline font-bold cursor-pointer select-none mb-4 list-none flex items-center gap-2">
        <span class="material-symbols-outlined text-sm">expand_more</span>
        Alle anderen ({otherStudents.length})
      </summary>
      <div class="space-y-4 mt-4">
        {#each otherStudents as student (student._id)}
          <a
            href="/s/{student._id}"
            class="bg-surface-container-low border border-outline-variant/20 p-4 rounded-xl flex items-center justify-between active:scale-[0.98] transition-transform"
          >
            <div class="flex items-center gap-3">
              <span class="material-symbols-outlined text-outline">person</span>
              <div>
                <h3 class="font-headline font-bold text-sm text-on-surface-variant">{student.name}</h3>
                <p class="text-xs text-outline">{student.lessonSlot || 'Kein Termin'}</p>
              </div>
            </div>
            <span class="material-symbols-outlined text-outline-variant text-sm">chevron_right</span>
          </a>
        {/each}
      </div>
    </details>
  {/if}
</section>

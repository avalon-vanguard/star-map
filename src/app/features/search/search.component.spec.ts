import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DataLoaderService, StarField } from '../../core/data/data-loader.service';
import { BodyRecord } from '../../shared/models/body.model';
import { DeepSkyRecord } from '../../shared/models/deepsky.model';
import { ExoplanetRecord } from '../../shared/models/exoplanet.model';
import { StarRecord } from '../../shared/models/star.model';
import { NavigationStore } from '../../shared/state/navigation.store';
import { SearchComponent } from './search.component';

function starRecord(id: number, name: string): StarRecord {
  return { id, name, x: 0, y: 0, z: 0, magnitude: 5, spectralType: 'G2V', colorIndex: 0.65 };
}

/** Enough "Iot ..." stars to fill the result list ahead of the moon Io, as the real index does. */
const STARS: StarRecord[] = [
  ...Array.from({ length: 12 }, (_, i) => starRecord(100 + i, `Iot Star ${i}`)),
  starRecord(1, 'Proxima Centauri'),
  // As the ETL files a Gaia star: no type, a BP−RP colour; and a star with neither.
  {
    ...starRecord(2, 'TRAPPIST-1'),
    spectralType: 'Unknown',
    colorIndex: 4.902,
    colorSystem: 'BP-RP',
  },
  { ...starRecord(3, 'KMT-2016-BLG-1107L'), spectralType: 'Unknown', colorIndex: null },
];

const IO: BodyRecord = {
  id: 'io',
  systemStarId: 0,
  name: 'Io',
  kind: 'moon',
  parentBodyId: 'jupiter',
  radiusKm: 1821,
  orbit: {
    semiMajorAxisAu: 0.002819,
    eccentricity: 0.004,
    inclinationDeg: 0,
    longitudeOfAscendingNodeDeg: 0,
    argumentOfPeriapsisDeg: 0,
    meanAnomalyAtEpochDeg: 0,
    epochJd: 2451545.0,
  },
  rates: {
    meanMotionDegPerDay: 203.4889583,
    longitudeOfAscendingNodeDegPerDay: 0,
    argumentOfPeriapsisDegPerDay: 0,
  },
  orbitSource: 'test',
};

const PROXIMA_B: ExoplanetRecord = {
  id: 'Proxima Cen b',
  hostStarId: 1,
  hostStarName: 'Proxima Centauri',
  name: 'Proxima Cen b',
  orbit: { semiMajorAxisAu: 0.0485, eccentricity: 0.02 },
};

class FakeDataLoaderService {
  loadStars(): Promise<StarField> {
    return Promise.resolve({ stars: STARS, positions: new Float32Array(STARS.length * 3) });
  }
  loadBodies(): Promise<BodyRecord[]> {
    return Promise.resolve([IO]);
  }
  loadExoplanets(): Promise<ExoplanetRecord[]> {
    return Promise.resolve([PROXIMA_B]);
  }
  loadDeepSky(): Promise<DeepSkyRecord[]> {
    return Promise.resolve([
      { id: 'NGC0224', name: 'Andromeda Galaxy', kind: 'galaxy', messier: 'M31' } as DeepSkyRecord,
    ]);
  }
}

describe('SearchComponent', () => {
  let fixture: ComponentFixture<SearchComponent>;
  let element: HTMLElement;
  let navigationStore: NavigationStore;
  let router: { navigate: ReturnType<typeof vi.fn> };

  async function type(query: string): Promise<void> {
    fixture.componentInstance.query.set(query);
    await fixture.whenStable();
  }

  function resultNames(): string[] {
    return [...element.querySelectorAll('[data-testid="search-results"] button')].map((button) =>
      (button.querySelector('span')?.textContent ?? '').trim(),
    );
  }

  beforeEach(async () => {
    router = { navigate: vi.fn().mockResolvedValue(true) };

    await TestBed.configureTestingModule({
      imports: [SearchComponent],
      providers: [
        { provide: DataLoaderService, useClass: FakeDataLoaderService },
        { provide: Router, useValue: router },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(SearchComponent);
    navigationStore = TestBed.inject(NavigationStore);
    await fixture.whenStable();
    element = fixture.nativeElement as HTMLElement;
  });

  it('shows no results until the query is long enough', async () => {
    await type('I');
    expect(element.querySelector('[data-testid="search-results"]')).toBeNull();
  });

  it('finds an exact match that sits behind thousands of stars in the index', async () => {
    // The regression this ranking exists for: the moon Io is indexed after every star, so the
    // old first-8-substring-hits scan filled up on "Iot ..." names and never reached it.
    await type('Io');
    expect(resultNames()[0]).toBe('Io');
  });

  it('lists more than eight matches, in a list that scrolls', async () => {
    // Eight unscrolled rows were all "HD 1" showed of its 27 563 matches.
    await type('Iot');
    expect(resultNames()).toHaveLength(12);
    // Held to a height, or overflow never comes into it and the list grows with its 50 rows (1849 px).
    const list = element.querySelector('[data-testid="search-results"]')!.classList;
    expect(list).toContain('max-h-64');
    expect(list).toContain('overflow-y-auto');
  });

  it('puts a host star ahead of its own planets', async () => {
    await type('Proxima');
    expect(resultNames()[0]).toBe('Proxima Centauri');
    expect(resultNames()).toContain('Proxima Cen b');
  });

  it('lists a star by the type its colour gives it where it has none, and never as "Unknown"', async () => {
    const kindLine = (): string =>
      (
        element.querySelector('[data-testid="search-results"] button span:last-child')
          ?.textContent ?? ''
      ).trim();
    await type('TRAPPIST-1');
    expect(kindLine()).toBe('Star · ~M8');
    await type('KMT-2016-BLG-1107L');
    expect(kindLine()).toBe('Star');
    // Classified for the rows shown only: over all 455 571 stars, each opening of the tab spent 140-230 ms on it.
    const index = (
      fixture.componentInstance as unknown as {
        index(): { entry: { kind: string; subtitle: string } }[];
      }
    ).index();
    expect(
      index
        .filter(({ entry }) => entry.kind === 'star')
        .every(({ entry }) => entry.subtitle === ''),
    ).toBe(true);
  });

  it('shows nothing for a query that matches nothing', async () => {
    await type('zzzzz');
    expect(element.querySelector('[data-testid="search-results"]')).toBeNull();
  });

  it('selects a star and returns to the galaxy route', async () => {
    await type('Proxima Centauri');
    element.querySelector<HTMLButtonElement>('[data-testid="search-results"] button')!.click();
    await fixture.whenStable();

    expect(navigationStore.selectedStarId()).toBe(1);
    expect(router.navigate).toHaveBeenCalledWith(['/'], { queryParamsHandling: 'merge' });
  });

  it('navigates straight to a body detail route', async () => {
    await type('Io');
    element.querySelector<HTMLButtonElement>('[data-testid="search-results"] button')!.click();
    await fixture.whenStable();

    expect(router.navigate).toHaveBeenCalledWith(['/body', 'io']);
  });

  it('turns the map toward a deep-sky object found by its Messier number, back on the galaxy route', async () => {
    await type('M31');
    expect(resultNames()).toEqual(['Andromeda Galaxy']);
    element.querySelector<HTMLButtonElement>('[data-testid="search-results"] button')!.click();
    await fixture.whenStable();

    expect(navigationStore.deepSkyTarget()).toBe('NGC0224');
    expect(navigationStore.selectedStarId()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(['/']);
  });

  it('clears the query after a selection, so the list closes', async () => {
    await type('Io');
    element.querySelector<HTMLButtonElement>('[data-testid="search-results"] button')!.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.query()).toBe('');
    expect(element.querySelector('[data-testid="search-results"]')).toBeNull();
  });

  it('clears the query on demand', async () => {
    await type('Io');
    fixture.componentInstance.clear();
    await fixture.whenStable();

    expect(element.querySelector('[data-testid="search-results"]')).toBeNull();
  });

  describe('from the keyboard', () => {
    const field = (): HTMLInputElement => element.querySelector('input')!;
    const options = (): HTMLElement[] => [
      ...element.querySelectorAll<HTMLElement>('[role="option"]'),
    ];
    function press(target: Element, key: string): KeyboardEvent {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    }

    it('picks the first result on Enter, as a click on it would, and nothing when nothing is listed', async () => {
      await type('zzzzz');
      press(field(), 'Enter');
      expect(router.navigate).not.toHaveBeenCalled();

      await type('Proxima');
      press(field(), 'Enter');
      await fixture.whenStable();
      expect(navigationStore.selectedStarId()).toBe(1);
      expect(fixture.componentInstance.query()).toBe('');
    });

    it('walks the list with the arrows, and comes back to the field from its top or on Escape', async () => {
      await type('Iot');
      // Prevented, or the caret would also jump to the end of the text on its way out.
      expect(press(field(), 'ArrowDown').defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(options()[0]);
      press(options()[0], 'ArrowDown');
      expect(document.activeElement).toBe(options()[1]);
      press(options()[1], 'ArrowUp');
      expect(document.activeElement).toBe(options()[0]);
      press(options()[0], 'ArrowUp');
      expect(document.activeElement).toBe(field());

      const last = options().at(-1)!;
      last.focus();
      press(last, 'ArrowDown');
      expect(document.activeElement).toBe(last);
      // Escape on an option only goes back to the field: the text stays, and the dock's Escape,
      // listening on the document, never hears it.
      const reachedPage = vi.fn();
      document.addEventListener('keydown', reachedPage);
      press(last, 'Escape');
      document.removeEventListener('keydown', reachedPage);
      expect(document.activeElement).toBe(field());
      expect(fixture.componentInstance.query()).toBe('Iot');
      expect(reachedPage).not.toHaveBeenCalled();
    });

    it('says what the field is, whether its list is open, and how many match, in a region that was there before', async () => {
      const status = element.querySelector('[aria-live="polite"]')!;
      expect(status.textContent?.trim()).toBe('');
      expect(field().getAttribute('role')).toBe('combobox');
      expect(field().getAttribute('aria-label')).toBe('Search stars, planets and exoplanets');
      expect(field().getAttribute('aria-expanded')).toBe('false');

      await type('Proxima');
      const list = element.querySelector('[role="listbox"]')!;
      expect(field().getAttribute('aria-expanded')).toBe('true');
      expect(field().getAttribute('aria-controls')).toBe(list.id);
      expect(options()).toHaveLength(2);
      expect(status.textContent?.trim()).toBe('Matches 2');

      await type('zzzzz');
      expect(field().getAttribute('aria-expanded')).toBe('false');
      expect(field().getAttribute('aria-controls')).toBeNull();
      expect(status.textContent?.trim()).toBe('Nothing in the catalog matches “zzzzz”');
    });
  });
});

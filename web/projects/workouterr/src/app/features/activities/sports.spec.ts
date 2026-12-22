// The one test that reads a file of the API's (contracts/README.md): every sport type the API can store must have a
// name and an icon here.
import sportTypes from '../../../../../../../api/src/Workouterr.Api/Features/Activities/strava-sport-types.json';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { appIcons } from '../../core/icons';
import { valueFormatFor } from '../session/services/session-format.testing';
import { sportIcons, sportOf } from './sports';

const types = sportTypes.map(({ type }) => type).sort();
const { translate } = valueFormatFor('REPS');

describe('the sports', () => {
  it('have an icon the app registers for every type the API can store, and no other', () => {
    expect(Object.keys(sportIcons).sort()).toEqual(types);
    expect(Object.values(sportIcons).filter((icon) => !(icon in appIcons))).toEqual([]);
  });

  it('tell a run, on any ground, from a walk', () => {
    expect(sportIcons).toMatchObject({
      Run: 'sport-shoe',
      TrailRun: 'sport-shoe',
      VirtualRun: 'sport-shoe',
      Walk: 'footprints',
    });
  });

  it('have a name in both languages for every type the API can store, and no other', () => {
    expect(Object.keys(english.sports).sort()).toEqual(types);
    expect(Object.keys(polish.sports).sort()).toEqual(types);
  });

  it("are named as Strava's archive names them: all in English, those seen in an archive in Polish", () => {
    expect(english.sports).toEqual(Object.fromEntries(sportTypes.map((sport) => [sport.type, sport.english])));
    const seenInPolish = sportTypes.filter((sport) => sport.polish !== undefined);
    expect(seenInPolish).toHaveLength(9);
    expect(polish.sports).toMatchObject(Object.fromEntries(seenInPolish.map((sport) => [sport.type, sport.polish])));
  });
});

describe('sportOf', () => {
  it("gives a known type its icon and its name in the app's language", () => {
    const ride = { sport: 'Jazda', sportType: 'Ride' };

    expect(sportOf(ride, translate)).toEqual({ icon: 'bike', name: 'Ride' });
    expect(sportOf({ sport: 'Ride', sportType: 'Ride' }, valueFormatFor('REPS', { language: 'pl' }).translate)).toEqual(
      { icon: 'bike', name: 'Jazda' },
    );
  });

  it('gives an unknown sport the general icon and its name as the archive wrote it', () => {
    expect(sportOf({ sport: 'Curling', sportType: null }, translate)).toEqual({ icon: 'activity', name: 'Curling' });
    // A type the API learnt after this build.
    expect(sportOf({ sport: 'Parkour', sportType: 'Parkour' }, translate)).toEqual({
      icon: 'activity',
      name: 'Parkour',
    });
    // Not a property every object has.
    expect(sportOf({ sport: 'Odd', sportType: 'constructor' }, translate)).toEqual({ icon: 'activity', name: 'Odd' });
  });
});

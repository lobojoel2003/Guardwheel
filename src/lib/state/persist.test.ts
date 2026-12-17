import { describe, expect, it } from 'vitest';
import { sampleData } from '../domain/sample.ts';
import { ImportError, migrate, parseBackup, serialize } from './persist.ts';

describe('persistence', () => {
	const today = '2026-07-04';

	it('round-trips the sample data', () => {
		const data = sampleData(today);
		expect(parseBackup(serialize(data), today)).toEqual(data);
	});

	it('fills defaults for older or partial files', () => {
		const data = sampleData(today);
		const partial = JSON.parse(serialize(data));
		delete partial.rules;
		delete partial.training;
		delete partial.facility.closureOrder;
		delete partial.guards[0].notes;
		const migrated = migrate(partial, today);
		expect(migrated.rules.maxContinuousMin).toBe(60);
		expect(migrated.training).toEqual([]);
		expect(migrated.facility.closureOrder).toEqual([]);
		expect(migrated.guards[0].notes).toBe('');
	});

	it('rejects files that are not backups', () => {
		expect(() => parseBackup('nope', today)).toThrow(ImportError);
		expect(() => parseBackup('[]', today)).toThrow(/not a Guardwheel backup/);
		expect(() => parseBackup('{"facility":{}}', today)).toThrow(/facility/);
		expect(() => parseBackup('{"facility":{"stands":[]}}', today)).toThrow(/roster/);
		expect(() =>
			parseBackup('{"schemaVersion":99,"facility":{"stands":[]},"guards":[]}', today)
		).toThrow(/newer/);
	});
});

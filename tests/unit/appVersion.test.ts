import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error módulo .mjs sin tipos (lo usa `npm run app:version`)
import { applyVersions, GRADLE, nextVersion, PBXPROJ, readVersions } from '../../scripts/app-version.mjs'

const gradle = readFileSync(GRADLE, 'utf8')
const pbx = readFileSync(PBXPROJ, 'utf8')

describe('versión de la app (Android e iPhone)', () => {
  it('los dos proyectos dicen la misma versión', () => {
    const v = readVersions(gradle, pbx)
    expect(v.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(v.build).toBeGreaterThanOrEqual(1)
  })

  it('calcula la versión siguiente', () => {
    expect(nextVersion('1.0.9', 'patch')).toBe('1.0.10')
    expect(nextVersion('1.4.2', 'minor')).toBe('1.5.0')
    expect(nextVersion('1.4.2', 'major')).toBe('2.0.0')
    expect(nextVersion('1.4.2', '1.4.2')).toBe('1.4.2')
    expect(nextVersion('1.4.2', '1.10.0')).toBe('1.10.0')
    expect(() => nextVersion('1.4.2', '1.3.9')).toThrow()
    expect(() => nextVersion('1.4.2', 'v2')).toThrow()
  })

  it('escribe versión y compilación en los dos lados', () => {
    const out = applyVersions(gradle, pbx, '1.2.3', 7)
    expect(readVersions(out.gradle, out.pbx)).toEqual({ version: '1.2.3', build: 7 })
    expect(out.gradle).toContain('versionCode 7')
    expect(out.pbx.match(/CURRENT_PROJECT_VERSION = 7;/g)?.length).toBe(pbx.match(/CURRENT_PROJECT_VERSION/g)?.length)
  })

  it('avisa si Android e iPhone no coinciden', () => {
    const bad = gradle.replace(/versionName "[^"]+"/, 'versionName "9.9.9"')
    expect(() => readVersions(bad, pbx)).toThrow(/no coinciden/)
  })

  it('la firma de Android sale de variables de entorno, nunca del repositorio', () => {
    expect(gradle).toContain('System.getenv("MYCEN_KEYSTORE_PATH")')
    expect(gradle).not.toMatch(/storePassword\s+["']/)
  })
})

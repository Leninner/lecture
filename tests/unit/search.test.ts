import { describe, expect, test } from 'vitest'
import { findMatches, fold } from '../../src/lib/search'

describe('fold', () => {
  // Cada uno crece o cambia de forma al normalizar, al bajar a minúscula, o las
  // dos cosas. Es justo donde un plegado ingenuo deja de cuadrar 1:1.
  const TRICKY = [
    'İstanbul', // U+0130: NFD son dos code points y `toLowerCase` da 'i̇'
    'ẞ y ß', // mayúscula sharp s
    'ﬁnal', // ligadura fi
    'Ǆungla ǅ', // dígrafo con tres cajas
    'ΐαμβος', // NFD de tres code points
    'Å vs Å', // U+00C5 contra A + anillo combinante
    'çañón ÉÈÊË',
    '👍 漢字 🇪🇸', // pares suplentes y banderas
    'Ⅻ ①', // números romanos y encerrados
    'ǰ ǩ ẛ', // más casos de casefolding largo
  ]

  test('la longitud cuadra 1:1 o todos los offsets mienten', () => {
    for (const sample of TRICKY) {
      expect(fold(sample), sample).toHaveLength(sample.length)
    }
  })

  test('la «İ» turca se pliega a una sola «i»', () => {
    // `'İ'.toLowerCase()` son dos caracteres; el plegado se queda con la raíz.
    expect('İ'.toLowerCase()).toHaveLength(2)
    expect(fold('İ')).toBe('i')
    expect(fold('İstanbul')).toBe('istanbul')
  })

  test('un offset sobre el texto plegado señala el mismo sitio en el real', () => {
    const text = 'En İzmir vive Ángela, y en ﬁnales de julio nadie duerme.'
    for (const needle of ['izmir', 'angela', 'ﬁnales', 'julio']) {
      const at = fold(text).indexOf(fold(needle))
      expect(at, needle).toBeGreaterThanOrEqual(0)
      // Recortar el texto *real* por ese offset tiene que dar la misma palabra.
      expect(fold(text.slice(at, at + needle.length)), needle).toBe(fold(needle))
    }
    expect(text.slice(fold(text).indexOf('izmir'), fold(text).indexOf('izmir') + 5)).toBe('İzmir')
  })

  test('quita tildes y baja a minúscula', () => {
    expect(fold('PÁJARO Cantó')).toBe('pajaro canto')
    expect(fold('Ñandú')).toBe('nandu')
  })

  test('todo blanco es un espacio: tabuladores, saltos y el espacio duro', () => {
    expect(fold('a\tb\nc d')).toBe('a b c d')
    expect(fold('a\tb\nc d')).toHaveLength(7)
  })

  test('un carácter que no crece se deja tal cual', () => {
    expect(fold('漢字 ①')).toBe('漢字 ①')
  })

  test('la marca combinante suelta sobrevive al plegado', () => {
    // Precio del 1:1: «Å» compuesta y «Å» descompuesta no se encuentran entre
    // sí. Quitar la marca acortaría la cadena y desalinearía los offsets, que es
    // peor que no encontrar una tilde escrita de la otra forma.
    expect(fold('Å')).toBe('a')
    expect(fold('Å')).toBe('å')
  })
})

describe('findMatches', () => {
  test('devuelve todas las posiciones, sin solapes', () => {
    expect(findMatches('abababa', 'aba')).toEqual([0, 4])
    expect(findMatches('sin nada', 'zzz')).toEqual([])
  })

  test('una aguja vacía no encuentra nada en vez de encontrarlo todo', () => {
    expect(findMatches('cualquier cosa', '')).toEqual([])
  })
})

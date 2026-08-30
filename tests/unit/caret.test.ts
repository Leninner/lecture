import { describe, expect, test } from 'vitest'
import { wordAt } from '../../src/features/reader/caret'

const at = (text: string, i: number) => text.slice(...Object.values(wordAt(text, i)))

describe('wordAt', () => {
  const line = 'el lector de PDFs'

  test('coge la palabra entera desde cualquiera de sus letras', () => {
    expect(at(line, 3)).toBe('lector')
    expect(at(line, 6)).toBe('lector')
    expect(at(line, 9)).toBe('lector')
  })

  test('en el borde de arranque cuenta como la palabra que empieza', () => {
    expect(at(line, 0)).toBe('el')
    expect(at(line, 13)).toBe('PDFs')
  })

  test('al final del texto, la última', () => {
    expect(at(line, line.length)).toBe('PDFs')
  })

  test('en un hueco se queda con la de la izquierda, que es la que se acaba de pasar', () => {
    // El dedo va hacia la derecha: soltar en el espacio no debe adelantar una
    // palabra que todavía no se ha tocado.
    expect(at(line, 2)).toBe('el')
    expect(at('uno   dos', 4)).toBe('uno')
  })

  test('si a la izquierda solo hay espacios, coge la de la derecha', () => {
    expect(at('   dos', 1)).toBe('dos')
  })

  test('un renglón sin palabras devuelve un rango vacío', () => {
    expect(wordAt('   ', 1)).toEqual({ start: 3, end: 3 })
  })

  test('los offsets fuera de rango se recortan en vez de reventar', () => {
    expect(at(line, -20)).toBe('el')
    expect(at(line, 900)).toBe('PDFs')
  })
})

import { useLiveQuery } from 'dexie-react-hooks'
import { type AnnotationRecord, listAnnotations } from '../../lib/db'

const NONE: AnnotationRecord[] = []

/** Anotaciones vivas del documento. La consulta es reactiva: crear, editar o
 *  borrar repinta la página y el panel sin avisar a nadie. */
export function useNotes(docId: string | null): AnnotationRecord[] | undefined {
  return useLiveQuery(
    () => (docId ? listAnnotations(docId) : Promise.resolve(NONE)),
    [docId],
  )
}

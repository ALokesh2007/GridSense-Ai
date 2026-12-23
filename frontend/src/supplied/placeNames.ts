/** Friendly screen labels; canonical asset mappings and citation IDs stay intact. */
export function placeName(value:string):string {
  return value.replace(/Village A\b/g,'Village 1').replace(/Village B\b/g,'Village 2')
    .replace(/Village C\b/g,'Village 3').replace(/Market road\b/gi,'Lane 2')
}

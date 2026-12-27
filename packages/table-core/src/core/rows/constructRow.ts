import { createRowValueCache } from './rowValue'
import type { Row } from '../../types/Row'
import type { Table_Internal } from '../../types/Table'
import type { TableFeatures } from '../../types/TableFeatures'
import type { RowData } from '../../types/type-utils'
import type { Row_CoreProperties } from './coreRowsFeature.types'

interface RowConstructor<
  TFeatures extends TableFeatures,
  TData extends RowData,
> {
  new (
    id: string,
    original: TData,
    index: number,
    depth: number,
    subRows: Array<Row<TFeatures, TData>> | undefined,
    parentId?: string,
  ): Row<TFeatures, TData>
  prototype: object
}

interface LazyRowFields {
  _lazySubRows: Array<unknown> | undefined
  _lazyValuesCache: Record<string, unknown> | undefined
}

function assignLazyRowFields(prototype: object): void {
  Object.defineProperties(prototype, {
    _valuesCache: {
      configurable: true,
      get(this: LazyRowFields) {
        this._lazyValuesCache ??= createRowValueCache()
        return this._lazyValuesCache
      },
      set(this: LazyRowFields, cache: Record<string, unknown> | undefined) {
        this._lazyValuesCache = cache
      },
    },
    subRows: {
      configurable: true,
      enumerable: true,
      get(this: LazyRowFields) {
        this._lazySubRows ??= []
        return this._lazySubRows
      },
      set(this: LazyRowFields, subRows: Array<unknown> | undefined) {
        this._lazySubRows = subRows
      },
    },
  })
}

/**
 * Caches one constructor per table so that all its rows share a prototype.
 */
function getRowConstructor<
  TFeatures extends TableFeatures,
  TData extends RowData,
>(
  table: Table_Internal<TFeatures, TData> & {
    _rowConstructor?: RowConstructor<TFeatures, TData>
  },
) {
  if (!table._rowPrototype) {
    table._rowPrototype = { table }
    // Assigned first, so that a feature can still replace either accessor
    assignLazyRowFields(table._rowPrototype)
    const features = Object.values(table._features)
    for (let i = 0; i < features.length; i++) {
      features[i]!.assignRowPrototype?.(table._rowPrototype, table)
    }
  }
  if (table._rowConstructor?.prototype !== table._rowPrototype) {
    // Assigning every field here lets engines store them together on the row.
    // It still invokes setters installed by features.
    const RowConstructor = function (
      this: Row_CoreProperties<TFeatures, TData> & LazyRowFields,
      id: string,
      original: TData,
      index: number,
      depth: number,
      subRows: Array<Row<TFeatures, TData>> | undefined,
      parentId?: string,
    ) {
      this._displayIndexCache = -1
      this._lazySubRows = subRows
      this._lazyValuesCache = undefined
      this.depth = depth
      this.id = id
      this.index = index
      this.original = original
      this.parentId = parentId
    } as unknown as RowConstructor<TFeatures, TData>
    RowConstructor.prototype = table._rowPrototype
    table._rowConstructor = RowConstructor
  }
  return table._rowConstructor
}

/**
 * Constructs a row instance from normalized table internals.
 *
 * This wires core properties, feature prototype APIs, and instance data used by table rendering and row-model operations.
 */
export const constructRow = <
  TFeatures extends TableFeatures,
  TData extends RowData,
>(
  table: Table_Internal<TFeatures, TData>,
  id: string,
  original: TData,
  rowIndex: number,
  depth: number,
  subRows?: Array<Row<TFeatures, TData>>,
  parentId?: string,
): Row<TFeatures, TData> => {
  const row = new (getRowConstructor(table))(
    id,
    original,
    rowIndex,
    depth,
    subRows,
    parentId,
  )

  // Initialize instance-specific data (e.g., caches) for features that need it
  const initFns = table._rowInstanceInitFns
  for (let i = 0; i < initFns.length; i++) {
    initFns[i]!(row)
  }

  return row
}

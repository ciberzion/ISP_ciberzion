import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import * as XLSX from 'xlsx'
import { createProduct, deleteProduct, fetchProducts, updateProduct } from '../../lib/inventory'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import type { Product } from '../../types'
import { Pagination } from '../../components/ui/Pagination'
import { canAccessProducts, canCreateProduct, canDeleteProduct } from '../../lib/permissions'

const productSchema = z.object({
  name: z.string().min(3),
  description: z.string().optional(),
  sku: z.string().min(1),
})

type ProductForm = z.infer<typeof productSchema>

export const ProductsPage = () => {
  const { profile } = useCurrentUser()
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [productToDelete, setProductToDelete] = useState<Product | null>(null)
  const [productToEdit, setProductToEdit] = useState<Product | null>(null)
  const [searchText, setSearchText] = useState('')
  const [page, setPage] = useState(1)
  const PAGE_SIZE = 10

  const form = useForm<ProductForm>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      description: '',
      sku: '',
    },
  })

  const editForm = useForm<ProductForm>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: '',
      description: '',
      sku: '',
    },
  })

  useEffect(() => {
    const loadProducts = async () => {
      setIsLoading(true)
      try {
        const data = await fetchProducts()
        setProducts(data)
      } catch (err) {
        console.error(err)
        setError(err instanceof Error ? err.message : 'No se pudieron cargar los productos')
      } finally {
        setIsLoading(false)
      }
    }

    void loadProducts()
  }, [])

  const onSubmit = async (values: ProductForm) => {
    setError(null)
    setIsSubmitting(true)

    try {
      const newProduct = await createProduct({
        name: values.name,
        description: values.description,
        sku: values.sku,
      })
      setProducts((current) => [newProduct, ...current])
      setPage(1)
      form.reset()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'No se pudo crear el producto')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!profile || !canAccessProducts(profile.role)) {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Productos</h2>
        <p className="mt-2 text-slate-300">No tienes permiso para gestionar productos.</p>
      </section>
    )
  }

  const filteredProducts = useMemo(() => {
    const term = searchText.trim().toLowerCase()
    if (!term) return products

    return products.filter((product) => {
      const name = product.name.toLowerCase()
      const sku = product.sku.toLowerCase()
      const description = (product.description ?? '').toLowerCase()
      return name.includes(term) || sku.includes(term) || description.includes(term)
    })
  }, [products, searchText])

  const pagedProducts = useMemo(
    () => filteredProducts.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filteredProducts, page],
  )

  const exportProductsToExcel = () => {
    const source = filteredProducts.length > 0 ? filteredProducts : products
    if (source.length === 0) {
      setError('No hay productos para exportar.')
      return
    }

    const rows = source.map((product) => ({
      SKU: product.sku,
      Producto: product.name,
      Descripcion: product.description ?? '',
      Creado: new Date(product.created_at).toLocaleString('es-MX'),
      Actualizado: new Date(product.updated_at).toLocaleString('es-MX'),
    }))

    const worksheet = XLSX.utils.json_to_sheet(rows)
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Productos')

    const dateTag = new Date().toISOString().slice(0, 10)
    XLSX.writeFile(workbook, `catalogo_productos_${dateTag}.xlsx`)
  }

  const openDeleteModal = (product: Product) => {
    setProductToDelete(product)
  }

  const openEditModal = (product: Product) => {
    setError(null)
    setProductToEdit(product)
    editForm.reset({
      name: product.name,
      sku: product.sku,
      description: product.description ?? '',
    })
  }

  const closeEditModal = () => {
    if (isEditing) return
    setProductToEdit(null)
  }

  const closeDeleteModal = () => {
    if (deletingId) return
    setProductToDelete(null)
  }

  const confirmDeleteProduct = async () => {
    if (!productToDelete) return
    setDeletingId(productToDelete.id)
    setError(null)
    try {
      await deleteProduct(productToDelete.id)
      setProducts((current) => {
        const next = current.filter((item) => item.id !== productToDelete.id)
        const maxPage = Math.max(1, Math.ceil(next.length / PAGE_SIZE))
        setPage((prev) => Math.min(prev, maxPage))
        return next
      })
      setProductToDelete(null)
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'No se pudo eliminar el producto')
    } finally {
      setDeletingId(null)
    }
  }

  const confirmEditProduct = async (values: ProductForm) => {
    if (!productToEdit) return
    setError(null)
    setIsEditing(true)
    try {
      const updated = await updateProduct(productToEdit.id, values)
      setProducts((current) => current.map((item) => (item.id === updated.id ? updated : item)))
      setProductToEdit(null)
    } catch (editError) {
      setError(editError instanceof Error ? editError.message : 'No se pudo editar el producto')
    } finally {
      setIsEditing(false)
    }
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Productos</h2>
        <p className="mt-2 text-sm text-slate-300">Administra el catálogo para el control de equipos.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <form
          className="space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
          onSubmit={form.handleSubmit(onSubmit)}
        >
          <h3 className="text-lg font-semibold text-slate-100">Agregar producto</h3>

          <label className="block space-y-1 text-sm">
            <span>Nombre del producto</span>
            <input
              type="text"
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('name')}
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span>SKU</span>
            <input
              type="text"
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              {...form.register('sku')}
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span>Descripción (opcional)</span>
            <textarea
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              rows={4}
              {...form.register('description')}
            />
          </label>

          {error ? <p className="text-sm text-red-400">{error}</p> : null}

          {canCreateProduct(profile.role) ? (
            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {isSubmitting ? 'Creando...' : 'Agregar producto'}
            </button>
          ) : (
            <p className="text-xs text-slate-400">Tu perfil puede consultar productos, pero no crear nuevos.</p>
          )}
        </form>

        <div className="rounded border border-slate-800 bg-slate-900 p-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-lg font-semibold text-slate-100">Productos registrados</h3>
            <button
              type="button"
              onClick={exportProductsToExcel}
              className="rounded border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-300 hover:bg-emerald-900/20"
            >
              Exportar a Excel
            </button>
          </div>

          <label className="mt-4 block space-y-1 text-sm">
            <span className="text-slate-300">Buscar producto</span>
            <input
              type="text"
              value={searchText}
              onChange={(event) => {
                setSearchText(event.target.value)
                setPage(1)
              }}
              placeholder="Ej. router, ONU, MW150US..."
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
            />
          </label>

          {isLoading ? (
            <p className="mt-4 text-slate-300">Cargando productos…</p>
          ) : filteredProducts.length === 0 ? (
            <p className="mt-4 text-slate-300">
              {products.length === 0 ? 'Aún no hay productos.' : 'No hay coincidencias para la búsqueda.'}
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {pagedProducts.map((product) => (
                <div key={product.id} className="rounded border border-slate-700 bg-slate-950 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-100">{product.name}</p>
                      <p className="text-sm text-slate-400">SKU: {product.sku}</p>
                      {product.description && (
                        <p className="text-sm text-slate-400">{product.description}</p>
                      )}
                    </div>
                    {canDeleteProduct(profile.role) ? (
                      <div className="flex items-center gap-1">
                        {canCreateProduct(profile.role) ? (
                          <button
                            type="button"
                            onClick={() => openEditModal(product)}
                            aria-label={`Editar producto ${product.name}`}
                            className="rounded p-2 text-sky-400 hover:bg-sky-900/20 hover:text-sky-300"
                            title="Editar producto"
                          >
                            ✏
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => openDeleteModal(product)}
                          disabled={deletingId === product.id}
                          aria-label={`Eliminar producto ${product.name}`}
                          className="rounded p-2 text-red-400 hover:bg-red-900/20 hover:text-red-300 disabled:opacity-50"
                          title="Eliminar producto"
                        >
                          {deletingId === product.id ? '…' : '🗑'}
                        </button>
                      </div>
                    ) : canCreateProduct(profile.role) ? (
                      <button
                        type="button"
                        onClick={() => openEditModal(product)}
                        aria-label={`Editar producto ${product.name}`}
                        className="rounded p-2 text-sky-400 hover:bg-sky-900/20 hover:text-sky-300"
                        title="Editar producto"
                      >
                        ✏
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
              <Pagination
                page={page}
                totalItems={filteredProducts.length}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      </div>
      {productToDelete ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-slate-100">Confirmar eliminación</h3>
            <p className="mt-2 text-sm text-slate-300">
              ¿Seguro que deseas eliminar el producto <span className="font-semibold text-slate-100">{productToDelete.name}</span>?
            </p>
            <p className="mt-1 text-xs text-slate-400">
              El producto se ocultará de la lista activa.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeDeleteModal}
                disabled={Boolean(deletingId)}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteProduct()}
                disabled={Boolean(deletingId)}
                className="rounded bg-red-600 px-3 py-2 text-sm font-medium text-white hover:bg-red-500 disabled:opacity-50"
              >
                {deletingId ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {productToEdit ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            className="w-full max-w-md rounded border border-slate-700 bg-slate-900 p-6 shadow-2xl"
            onSubmit={editForm.handleSubmit(confirmEditProduct)}
          >
            <h3 className="text-lg font-semibold text-slate-100">Editar producto</h3>
            <div className="mt-4 space-y-3">
              <label className="block space-y-1 text-sm">
                <span>Nombre del producto</span>
                <input
                  type="text"
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  {...editForm.register('name')}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>SKU</span>
                <input
                  type="text"
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  {...editForm.register('sku')}
                />
              </label>
              <label className="block space-y-1 text-sm">
                <span>Descripción (opcional)</span>
                <textarea
                  className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
                  rows={3}
                  {...editForm.register('description')}
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={closeEditModal}
                disabled={isEditing}
                className="rounded border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isEditing}
                className="rounded bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                {isEditing ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  )
}

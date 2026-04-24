import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { createProduct, fetchProducts } from '../../lib/inventory'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import type { Product } from '../../types'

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

  const form = useForm<ProductForm>({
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
        setError(err instanceof Error ? err.message : 'Failed to load products')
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
      form.reset()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Failed to create product')
    } finally {
      setIsSubmitting(false)
    }
  }

  if (profile?.role !== 'superuser') {
    return (
      <section className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-xl font-semibold text-slate-100">Products</h2>
        <p className="mt-2 text-slate-300">Only superuser can manage products.</p>
      </section>
    )
  }

  return (
    <section className="space-y-6">
      <div className="rounded border border-slate-800 bg-slate-900 p-6">
        <h2 className="text-2xl font-semibold text-slate-100">Products</h2>
        <p className="mt-2 text-sm text-slate-300">Manage product catalog for equipment tracking.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <form
          className="space-y-4 rounded border border-slate-800 bg-slate-900 p-6"
          onSubmit={form.handleSubmit(onSubmit)}
        >
          <h3 className="text-lg font-semibold text-slate-100">Add Product</h3>

          <label className="block space-y-1 text-sm">
            <span>Product Name</span>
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
            <span>Description (optional)</span>
            <textarea
              className="w-full rounded border border-slate-700 bg-slate-950 px-3 py-2"
              rows={4}
              {...form.register('description')}
            />
          </label>

          {error ? <p className="text-sm text-red-400">{error}</p> : null}

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full rounded bg-indigo-600 px-3 py-2 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isSubmitting ? 'Creating...' : 'Add Product'}
          </button>
        </form>

        <div className="rounded border border-slate-800 bg-slate-900 p-6">
          <h3 className="text-lg font-semibold text-slate-100">Existing Products</h3>

          {isLoading ? (
            <p className="mt-4 text-slate-300">Loading products…</p>
          ) : products.length === 0 ? (
            <p className="mt-4 text-slate-300">No products yet.</p>
          ) : (
            <div className="mt-4 space-y-3">
              {products.map((product) => (
                <div key={product.id} className="rounded border border-slate-700 bg-slate-950 p-3">
                  <p className="font-semibold text-slate-100">{product.name}</p>
                  <p className="text-sm text-slate-400">SKU: {product.sku}</p>
                  {product.description && (
                    <p className="text-sm text-slate-400">{product.description}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

import { useState, type FormEvent } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { Search } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

export function SearchDialog() {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState('')
  const navigate = useNavigate()
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void navigate({ to: '/', search: { q: value.trim() || undefined, sort: 'recent', tab: 'all', page: 1 }, hash: 'catalogo' })
    setOpen(false)
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><button type="button" aria-label="Buscar NFTs" className="hover:text-accent"><Search size={18} aria-hidden /></button></DialogTrigger>
      <DialogContent>
        <DialogTitle className="text-base font-bold">Buscar NFTs</DialogTitle>
        <DialogDescription className="text-muted mt-1 text-xs">Procure por nome, ID do token ou coleção.</DialogDescription>
        <form onSubmit={submit} className="mt-4 flex gap-2" role="search">
          <label htmlFor="header-search" className="sr-only">Termo de busca</label>
          <input id="header-search" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Explorar coleções" autoComplete="off"
            className="bg-bg border-line focus:border-accent h-11 flex-1 rounded-md border px-3 text-sm" />
          <Button type="submit">Buscar</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

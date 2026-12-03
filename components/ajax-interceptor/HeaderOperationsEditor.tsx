import { Plus, X } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type {
  HeaderOperation,
  HeaderOperationAction,
} from '@/types/ajax-interceptor'

type HeaderOperationsEditorProps = {
  value: HeaderOperation[]
  onChange: (value: HeaderOperation[]) => void
  disabled?: boolean
}

export function HeaderOperationsEditor({
  value,
  onChange,
  disabled = false,
}: HeaderOperationsEditorProps) {
  const rowIdsRef = useRef<string[]>([])
  if (rowIdsRef.current.length !== value.length) {
    rowIdsRef.current = value.map(() =>
      globalThis.crypto?.randomUUID
        ? globalThis.crypto.randomUUID()
        : `header-op-${Math.random().toString(36).slice(2, 10)}`,
    )
  }

  const update = (index: number, patch: Partial<HeaderOperation>) => {
    onChange(
      value.map((operation, operationIndex) =>
        operationIndex === index ? { ...operation, ...patch } : operation,
      ),
    )
  }

  const remove = (index: number) => {
    onChange(value.filter((_, operationIndex) => operationIndex !== index))
  }

  const add = () => {
    onChange([...value, { action: 'set', name: '', value: '' }])
  }

  return (
    <div className="flex flex-col gap-1.5">
      {value.length === 0 ? (
        <p className="text-xs text-muted-foreground">暂无请求头操作</p>
      ) : (
        value.map((operation, index) => (
          <div
            key={rowIdsRef.current[index] ?? index}
            className="flex items-center gap-1.5"
          >
            <Select
              value={operation.action}
              onValueChange={(next) => {
                const action = next as HeaderOperationAction
                update(index, {
                  action,
                  value: action === 'remove' ? '' : operation.value,
                })
              }}
              disabled={disabled}
            >
              <SelectTrigger
                size="sm"
                aria-label={`请求头操作 ${index + 1}`}
                className="w-20 shrink-0"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="set">设置</SelectItem>
                <SelectItem value="remove">删除</SelectItem>
              </SelectContent>
            </Select>
            <Input
              aria-label={`请求头名称 ${index + 1}`}
              value={operation.name}
              onChange={(event) => update(index, { name: event.target.value })}
              placeholder="Header 名称"
              disabled={disabled}
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 font-mono"
            />
            <Input
              aria-label={`请求头值 ${index + 1}`}
              value={operation.value}
              onChange={(event) => update(index, { value: event.target.value })}
              placeholder="值"
              disabled={disabled || operation.action === 'remove'}
              spellCheck={false}
              autoComplete="off"
              className="min-w-0 flex-1 font-mono"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={() => remove(index)}
              disabled={disabled}
              aria-label={`移除请求头操作 ${index + 1}`}
            >
              <X className="size-3" />
            </Button>
          </div>
        ))
      )}
      <Button
        type="button"
        variant="outline"
        size="xs"
        onClick={add}
        disabled={disabled}
        className="self-start"
      >
        <Plus className="size-3" />
        添加请求头操作
      </Button>
    </div>
  )
}

import { useEffect, useState } from 'react';
import { loadTasks } from './api';
import type { Task } from './api';

interface TasksProps {
  worktree: string;
  onRun: (task: Task) => void;
}

export function Tasks({ worktree, onRun }: TasksProps) {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadTasks(worktree)
      .then((list) => {
        if (!cancelled) {
          setTasks(list);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setTasks([]);
          setError(String(e));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [worktree]);

  if (error) return <p className="hint">{error}</p>;
  if (tasks.length === 0) return <p className="hint">No package.json scripts in this folder.</p>;

  return (
    <div className="bots">
      {tasks.map((task) => (
        <div key={task.name} className="bot-row">
          <button className="bot-name" title={task.command} onClick={() => onRun(task)}>
            <span className="bot-name-main">
              <span className="bot-name-text">{task.name}</span>
            </span>
            <span className="bot-meta">run</span>
          </button>
        </div>
      ))}
    </div>
  );
}

import type { Member, MemberList } from '../../../shared/api';
import { SECOND } from '../../../shared/time';
import { api } from '../api-client';
import { attempt, byId, createElement, onClick } from '../dom';
import { describeOpenness } from '../format';

const REMOVE_WARNING =
  'This clears their status and deletes their data. They can join again unless you’ve stopped new people joining.';

/** The owner's "People" tab. Returns what to run when it's opened. */
export function mountMembersPanel(): () => void {
  const openness = byId('openness', HTMLElement);
  const toggle = byId('set-open', HTMLButtonElement);
  const title = byId('people-title', HTMLElement);
  const list = byId('people', HTMLElement);
  const problem = byId('people-problem', HTMLElement);
  let isOpen = false;

  mountLinkToShare(problem);
  onClick(toggle, problem, async () => {
    render(await api.setOpen(!isOpen));
  });

  function render(memberList: MemberList): void {
    const { members, capacity } = memberList;
    isOpen = memberList.isOpen;
    openness.textContent = describeOpenness(memberList);
    toggle.textContent = isOpen ? 'Stop new people joining' : 'Let new people join';
    title.textContent = members.length
      ? `${String(members.length)} of ${String(capacity)} places used`
      : 'Nobody has joined yet';
    list.replaceChildren(...members.map(createItem));
  }

  function createItem({ id, joinedAt }: Member): HTMLElement {
    const date = new Date(joinedAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const button = createElement('button', 'quiet', 'Remove');
    button.type = 'button';
    button.addEventListener('click', () => {
      if (!confirm(`Remove the person who joined ${date}? ${REMOVE_WARNING}`)) return;
      void attempt(button, problem, async () => {
        render(await api.removeMember(id));
      });
    });
    return createElement('li', '', createElement('span', '', `Joined ${date}`), button);
  }

  return () => {
    void attempt(toggle, problem, async () => {
      render(await api.getMembers());
    });
  };
}

function mountLinkToShare(problem: HTMLElement): void {
  const link = byId('app-link', HTMLInputElement);
  const copy = byId('app-link-copy', HTMLButtonElement);
  link.value = location.origin;
  onClick(copy, problem, async () => {
    await navigator.clipboard.writeText(link.value);
    copy.textContent = 'Copied';
    setTimeout(() => {
      copy.textContent = 'Copy';
    }, 2 * SECOND);
  });
}

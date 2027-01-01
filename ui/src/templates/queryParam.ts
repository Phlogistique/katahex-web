import { useEventListener } from '@vueuse/core';
import { computed, ref } from 'vue';

/** A choice kept in the URL's query parameter `name`, absent while it is `initial`: each change is a history entry, unless `save` is 'replaceState'. */
export const useQueryParam = <T extends string>(name: string, initial: T, save: 'pushState' | 'replaceState' = 'pushState') => {
    const read = () => (new URLSearchParams(location.search).get(name) as T | null) ?? initial;
    const value = ref(read());
    useEventListener('popstate', () => value.value = read());
    return computed<T>({
        get: () => value.value,
        set: choice => {
            const query = new URLSearchParams(location.search);
            if (choice === initial) query.delete(name);
            else query.set(name, choice);
            const search = `${query}`;
            history[save](null, '', `${location.pathname}${search && `?${search}`}${location.hash}`);
            value.value = choice;
        },
    });
};

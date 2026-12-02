import { useLocation, useNavigate, useSearchParams } from 'react-router';

export function useClientDetail(parameter: string) {
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useSearchParams();
  const detail = query.get(parameter);

  function openDetail(key: string) {
    const next = new URLSearchParams(query);
    next.set(parameter, key);
    setQuery(next, {
      replace: detail !== null,
      state: {
        ...location.state,
        clientDetailOrigin: detail === null ? parameter : location.state?.clientDetailOrigin,
      },
    });
  }

  function closeDetail() {
    if (location.state?.clientDetailOrigin === parameter) {
      void navigate(-1);
      return;
    }
    const next = new URLSearchParams(query);
    next.delete(parameter);
    setQuery(next, { replace: true, state: location.state });
  }

  return { detail, openDetail, closeDetail };
}

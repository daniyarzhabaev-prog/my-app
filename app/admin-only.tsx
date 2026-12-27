import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export function AdminOnly() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">
          <h1>Нет доступа</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p>Этот раздел доступен только руководителю.</p>
      </CardContent>
    </Card>
  );
}
